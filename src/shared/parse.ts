import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { companySchema, expectedSchema, type Expected, type LineUnit, type SopUnit, type Sources } from './types.ts'

export const SOP_DOCS = ['sop-1', 'sop-2', 'sop-3'] as const
export const INTERVIEW_DOCS = ['int-1', 'int-2', 'int-3', 'int-4', 'int-5'] as const

/** Carries a location but never file contents, so it is safe to print for the holdout. */
export class DataError extends Error {
  readonly where: string
  constructor(where: string, problem: string) {
    super(`${where}: ${problem}`)
    this.where = where
  }
}

const lines = (text: string): string[] => text.replace(/^\uFEFF/, '').split(/\r?\n/)

export function parseSop(doc: string, text: string): SopUnit[] {
  const units: SopUnit[] = []
  for (const line of lines(text)) {
    const heading = /^##\s+(S\d+)(?:[\s:]+(.*))?$/.exec(line)
    if (heading) {
      const id = `${doc}:${heading[1]}`
      if (units.some((u) => u.id === id)) throw new DataError(id, 'duplicate section')
      units.push({ kind: 'sop', id, doc, title: (heading[2] ?? '').trim(), text: '' })
    } else if (/^\s*##(?!#)/.test(line)) {
      throw new DataError(doc, 'a "##" heading without a section ID')
    } else {
      const unit = units.at(-1)
      if (unit) unit.text += `${line}\n`
    }
  }
  if (units.length === 0) throw new DataError(doc, 'no sections')
  for (const unit of units) {
    unit.text = unit.text.trim()
    if (!unit.text) throw new DataError(unit.id, 'empty section')
  }
  return units
}

export function parseInterview(doc: string, text: string): { speaker: string; units: LineUnit[] } {
  const header: string[] = []
  const units: LineUnit[] = []
  for (const line of lines(text)) {
    const start = /^\s*(L\d+)\s+([QA]):\s*(.*)$/.exec(line)
    const last = units.at(-1)
    if (start) {
      const id = `${doc}:${start[1]}`
      if (units.some((u) => u.id === id)) throw new DataError(id, 'duplicate line')
      units.push({ kind: 'line', id, doc, speaker: '', who: start[2] === 'Q' ? 'Q' : 'A', text: start[3] ?? '' })
    } else if (/^\W*L\d+\b/.test(line)) {
      throw new DataError(last?.id ?? doc, 'the next line marker is malformed')
    } else if (last) {
      if (line.trim()) last.text += `\n${line.trim()}`
    } else if (line.trim()) {
      header.push(line.trim())
    }
  }
  const speaker = (header.at(-1) ?? '').replace(/^#+\s*/, '').replace(/^(role|speaker)\s*:\s*/i, '').trim()
  if (!speaker) throw new DataError(doc, 'no role before the first line')
  if (!units.some((u) => u.who === 'A')) throw new DataError(doc, 'no answers')
  for (const unit of units) {
    unit.speaker = speaker
    if (!unit.text.trim()) throw new DataError(unit.id, 'empty line')
  }
  return { speaker, units }
}

function readText(dir: string, file: string): string {
  try {
    return readFileSync(join(dir, file), 'utf8')
  } catch {
    throw new DataError(file, 'missing or unreadable')
  }
}

function readJson(dir: string, file: string): unknown {
  const text = readText(dir, file)
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new DataError(file, 'not valid JSON')
  }
}

type Parser<T> = {
  safeParse(value: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; code?: string | undefined }[] } }
}

function parseWith<T>(schema: Parser<T>, value: unknown, file: string): T {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  // Path keys come from the schema, so they hold no file contents.
  throw new DataError(file, `${issue?.code ?? 'invalid'} at ${issue?.path.map(String).join('.') || 'root'}`)
}

export function loadSources(dir: string): Sources {
  const company = parseWith(companySchema, readJson(dir, 'company.json'), 'company.json')
  const speakers: Record<string, string> = {}
  const sops = SOP_DOCS.flatMap((doc) => parseSop(doc, readText(dir, `sops/${doc}.md`)))
  const answers = INTERVIEW_DOCS.flatMap((doc) => {
    const { speaker, units } = parseInterview(doc, readText(dir, `interviews/${doc}.md`))
    speakers[doc] = speaker
    return units
  })
  const steps = company.steps.map((s) => s.id)
  if (new Set(steps).size !== steps.length) throw new DataError('company.json', 'duplicate step ID')
  if (company.steps.some((s) => s.ownerRole !== null && !company.roles.includes(s.ownerRole))) throw new DataError('company.json', 'a step owner is not a listed role')
  if (company.roles.some((r) => r.includes(','))) throw new DataError('company.json', 'a role contains a comma')
  return { company, units: [...sops, ...answers], speakers }
}

export function loadExpected(dir: string): Expected {
  return parseWith(expectedSchema, readJson(dir, 'expected.json'), 'expected.json')
}
