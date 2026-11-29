import { z } from 'zod'
import { canonicalId, checkId, cleanParams, columnState, isCheckName, ORDER_COLUMNS, REFUND_COLUMNS, runCheck, type Records } from '../shared/records.ts'
import type { Questions, Rejection, SavedCheck, Statement } from '../shared/run.ts'
import { gapTypeSchema, type Sources } from '../shared/types.ts'
import { call, type Ai } from './ai.ts'
import { statementProblem, unsupportedParam, validateGaps } from './validate.ts'

export type Prompts = { statements: string; checks: string; gaps: string; questions: string }
export type Context = { ai: Ai; calls: string; prompts: Prompts }

/** A step whose output stayed invalid after its retries. The run ends and is reported as failed. */
export class StepError extends Error {}

async function ask<T>(ctx: Context, step: keyof Prompts, input: string, schema: z.ZodType<T>): Promise<T> {
  const result = await call(ctx.ai, ctx.calls, step, `${ctx.prompts[step]}\n\n${input}`, schema)
  if (!result.ok) throw new StepError(`${step}: ${result.problem} after ${result.attempts} attempts`)
  return result.value
}

const source = (id: string, label: string, text: string): string => `<source id="${id}" ${label}>\n${text}\n</source>`
const json = (value: unknown): string => JSON.stringify(value, null, 1)

const statementsReply = z.object({ statements: z.array(z.object({ source: z.string(), topic: z.string().min(1), claim: z.string().min(1), quote: z.string().min(1) })) })

export async function extractStatements(ctx: Context, sources: Sources): Promise<{ statements: Statement[]; rejected: Rejection[] }> {
  const input = sources.units.map((u) => (u.kind === 'sop' ? source(u.id, `section="${u.title}"`, u.text) : source(u.id, `speaker="${u.speaker}" kind="${u.who === 'Q' ? 'question' : 'answer'}"`, u.text))).join('\n')
  const reply = await ask(ctx, 'statements', input, statementsReply)
  const units = new Map(sources.units.map((u) => [u.id, u]))
  const statements: Statement[] = []
  const rejected: Rejection[] = []
  reply.statements.forEach((s, i) => {
    const problem = statementProblem(s, units)
    if (problem) rejected.push({ step: 'statements', item: `statement ${i + 1} (${s.source})`, problem })
    else statements.push({ id: `st-${String(i + 1).padStart(3, '0')}`, ...s })
  })
  return { statements, rejected }
}

const checksReply = z.object({
  checks: z.array(z.object({ statement: z.string(), name: z.string(), params: z.array(z.string()) })),
  notCheckable: z.array(z.string()),
})

const listed = (statements: Statement[]): string => json(statements.map(({ id, source, topic, claim, quote }) => ({ id, source, topic, claim, quote })))

export async function chooseChecks(ctx: Context, sources: Sources, records: Records, statements: Statement[]): Promise<{ checks: SavedCheck[]; notCheckable: string[]; rejected: Rejection[] }> {
  const input = `Roles: ${json(sources.company.roles)}\nRefund columns: ${json(REFUND_COLUMNS)}\nOrder columns: ${json(ORDER_COLUMNS)}\n<source id="statements">\n${listed(statements)}\n</source>`
  const reply = await ask(ctx, 'checks', input, checksReply)
  const byId = new Map(statements.map((s) => [s.id, s]))
  const checks = new Map<string, SavedCheck>()
  const rejected: Rejection[] = []
  for (const item of reply.checks) {
    const statement = byId.get(item.statement)
    const params = isCheckName(item.name) ? cleanParams(item.name, item.params) : null
    const problem =
      !statement ? 'unknown statement'
      : !isCheckName(item.name) ? 'not in the catalog'
      : !params ? 'parameters do not fit'
      : unsupportedParam(item.name, params, statement.quote) ? 'parameter is not in the quote'
      : null
    if (problem || !params || !isCheckName(item.name)) {
      rejected.push({ step: 'checks', item: `${item.name.slice(0, 40)} for ${item.statement.slice(0, 20)}`, problem: problem ?? 'parameters do not fit' })
      continue
    }
    const key = canonicalId(checkId(item.name, params))
    const saved = checks.get(key)
    if (!saved) checks.set(key, { ...runCheck(records, item.name, params), statements: [item.statement] })
    else if (!saved.statements.includes(item.statement)) saved.statements.push(item.statement)
  }
  return { checks: [...checks.values()], notCheckable: reply.notCheckable.filter((id) => byId.has(id)), rejected }
}

const gapsReply = z.object({
  gaps: z.array(z.object({
    type: gapTypeSchema,
    rule: z.string().min(1),
    summary: z.string().min(1),
    statements: z.array(z.string()),
    checks: z.array(z.string()),
    meta: z.array(z.string()),
    neededStatus: z.string().nullable(),
  })),
})

export function metadata(sources: Sources, records: Records, checks: SavedCheck[]): string {
  const names = new Set<string>([...REFUND_COLUMNS, ...ORDER_COLUMNS, ...checks.filter((c) => c.name === 'field_exists').flatMap((c) => c.params)])
  return json({
    owners: Object.fromEntries(sources.company.steps.map((s) => [`meta:owner:${s.id}`, s.ownerRole])),
    columns: Object.fromEntries([...names].map((name) => [`meta:column:${name}`, columnState(records, name)])),
    'meta:status': records.statuses,
  })
}

export async function proposeGaps(ctx: Context, sources: Sources, records: Records, statements: Statement[], checks: SavedCheck[]): Promise<ReturnType<typeof validateGaps>> {
  const results = checks.map((c) => ({ id: c.id, statements: c.statements, total: c.total, violations: c.violations, missing: c.missing }))
  const speakers = Object.fromEntries(Object.entries(sources.speakers))
  const input = `Roles: ${json(sources.company.roles)}\nSpeakers: ${json(speakers)}\nMetadata: ${metadata(sources, records, checks)}\nCheck results: ${json(results)}\n<source id="statements">\n${listed(statements)}\n</source>`
  const reply = await ask(ctx, 'gaps', input, gapsReply)
  return validateGaps(reply.gaps, { sources, records, statements, checks })
}

const questionsReply = z.object({ questions: z.array(z.object({ role: z.string(), questions: z.array(z.string().min(1)).min(1) })) })

export async function suggestQuestions(ctx: Context, sources: Sources): Promise<{ questions: Questions[]; rejected: Rejection[] }> {
  const sops = sources.units.filter((u) => u.kind === 'sop').map((u) => source(u.id, '', u.text)).join('\n')
  const reply = await ask(ctx, 'questions', `Roles: ${json(sources.company.roles)}\n${sops}`, questionsReply)
  const questions = reply.questions.filter((q) => sources.company.roles.includes(q.role))
  const rejected = reply.questions.filter((q) => !sources.company.roles.includes(q.role)).map((q) => ({ step: 'questions', item: q.role.slice(0, 40), problem: 'unknown role' }))
  const missing = sources.company.roles.filter((role) => !questions.some((q) => q.role === role))
  return { questions, rejected: [...rejected, ...missing.map((role) => ({ step: 'questions', item: role, problem: 'no questions' }))] }
}
