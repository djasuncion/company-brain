import { canonicalId, columnState, paramKinds, showsViolation, type CheckName, type CheckResult, type Records } from '../shared/records.ts'
import type { Gap, Rejection, Statement } from '../shared/run.ts'
import type { GapType, Sources, Unit } from '../shared/types.ts'

export const collapseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim()

export function quoteIsInSource(quote: string, unitText: string): boolean {
  const needle = collapseWhitespace(quote)
  return needle.length > 0 && collapseWhitespace(unitText).includes(needle)
}

/** Returns why a statement is rejected, or null. Only SOP sections and answers can be quoted. */
export function statementProblem(statement: { source: string; quote: string }, units: Map<string, Unit>): string | null {
  const unit = units.get(statement.source)
  if (!unit) return 'unknown source'
  if (unit.kind === 'line' && unit.who === 'Q') return 'quotes a question'
  return quoteIsInSource(statement.quote, unit.text) ? null : 'quote is not in the source'
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const TENS: Record<string, number> = { thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }

/** Every number in the text, written in digits or as a word, with weeks also as days. */
export function numbersIn(text: string): number[] {
  const found: number[] = []
  const pattern = /(\d[\d,]*(?:\.\d+)?|[a-z]+)(?:[\s-]+(weeks?))?/gi
  for (const match of text.toLowerCase().matchAll(pattern)) {
    const token = match[1] ?? ''
    let n: number | undefined
    if (/^\d/.test(token)) n = Number(token.replace(/,/g, ''))
    else if (token === 'a' && match[2]) n = 1
    else if (WORDS.includes(token)) n = WORDS.indexOf(token)
    else n = TENS[token]
    if (n === undefined || Number.isNaN(n)) continue
    if (match[2]) found.push(n * 7)
    if (token !== 'a') found.push(n)
  }
  return found
}

export function unsupportedParam(name: CheckName, params: readonly string[], quote: string): boolean {
  const numbers = numbersIn(quote)
  return paramKinds(name).some((kind, i) => {
    const param = Number(params[i])
    if (kind === 'cents') return !numbers.some((n) => Math.round(n * 100) === param)
    if (kind === 'days') return !numbers.includes(param)
    return false
  })
}

export type Candidate = { type: GapType; rule: string; summary: string; statements: string[]; checks: string[]; meta: string[]; neededStatus: string | null }
export type Facts = { sources: Sources; records: Records; statements: Statement[]; checks: CheckResult[] }

const norm = (text: string): string => collapseWhitespace(text).toLowerCase()

export function gapProblem(candidate: Candidate, facts: Facts): string | null {
  const statements = candidate.statements.map((id) => facts.statements.find((s) => s.id === id))
  if (statements.length === 0) return 'cites no statement'
  if (statements.some((s) => !s)) return 'cites an unknown statement'
  const sop = statements.filter((s) => s?.source.startsWith('sop-'))
  const people = statements.filter((s) => s?.source.startsWith('int-'))
  const checks = candidate.checks.map((id) => facts.checks.find((c) => canonicalId(c.id) === canonicalId(id)))
  if (checks.some((c) => !c)) return 'cites a check that was not run'
  for (const id of candidate.meta) {
    const known =
      id === 'meta:status' ||
      /^meta:column:[a-z][a-z0-9_]*$/.test(id) ||
      facts.sources.company.steps.some((s) => id === `meta:owner:${s.id}`)
    if (!known) return 'cites unknown metadata'
  }

  switch (candidate.type) {
    case 'sop_vs_people':
      if (!sop.length) return 'needs an SOP statement'
      return people.length ? null : 'needs an interview statement'
    case 'sop_vs_records':
      if (!sop.length) return 'needs an SOP statement'
      return checks.some((c) => c && showsViolation(c)) ? null : 'needs a record check with a violation'
    case 'people_vs_people':
      return new Set(people.map((s) => s?.source.split(':')[0])).size >= 2 ? null : 'needs two interviews'
    case 'no_sop':
      if (!people.length) return 'needs an interview statement'
      return sop.length ? 'cites an SOP statement' : null
    case 'no_owner':
      return facts.sources.company.steps.some((s) => s.ownerRole === null && candidate.meta.includes(`meta:owner:${s.id}`)) ? null : 'needs a step without an owner'
    case 'data_not_recorded': {
      const columns = candidate.meta.filter((id) => id.startsWith('meta:column:')).map((id) => id.slice('meta:column:'.length))
      return columns.some((c) => columnState(facts.records, c) !== 'used') ? null : 'needs a missing or empty column'
    }
    case 'system_unsupported': {
      if (!candidate.meta.includes('meta:status')) return 'needs the status list'
      const needed = norm(candidate.neededStatus ?? '')
      if (!needed) return 'names no status'
      if (facts.records.statuses.some((s) => norm(s) === needed)) return 'the status exists'
      return statements.some((s) => s && norm(s.quote).includes(needed)) ? null : 'the status is not in a cited quote'
    }
  }
}

export function evidenceOf(candidate: Candidate, statements: Statement[]): string[] {
  const units = candidate.statements.flatMap((id) => statements.find((s) => s.id === id)?.source ?? [])
  return [...new Set([...units, ...candidate.checks, ...candidate.meta].map(canonicalId))].sort()
}

export function validateGaps(candidates: Candidate[], facts: Facts): { gaps: Gap[]; rejected: Rejection[] } {
  const gaps: Gap[] = []
  const rejected: Rejection[] = []
  const seen = new Set<string>()
  candidates.forEach((candidate, i) => {
    const item = `candidate ${i + 1} (${candidate.type})`
    const problem = gapProblem(candidate, facts)
    if (problem) return rejected.push({ step: 'gaps', item, problem })
    const evidence = evidenceOf(candidate, facts.statements)
    const key = `${candidate.type}|${evidence.join('|')}`
    if (seen.has(key)) return rejected.push({ step: 'gaps', item, problem: 'duplicate' })
    seen.add(key)
    gaps.push({
      id: `gap-${String(gaps.length + 1).padStart(2, '0')}`,
      type: candidate.type,
      rule: candidate.rule,
      summary: candidate.summary,
      statements: candidate.statements,
      checks: candidate.checks.map(canonicalId),
      meta: candidate.meta,
      neededStatus: candidate.neededStatus,
      evidence,
    })
  })
  return { gaps, rejected }
}
