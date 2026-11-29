import { evidenceOf, gapProblem, statementProblem, unsupportedParam } from '../pipeline/validate.ts'
import { canonicalId, parseCheckId, runCheck, type Records } from '../shared/records.ts'
import type { Gap, Manifest, Run } from '../shared/run.ts'
import type { Expected, Sources } from '../shared/types.ts'

export const PASS = { found: 12, falseAlarms: 3 } as const

export type Score = {
  planted: number
  found: { expected: string; gap: string }[]
  missed: string[]
  falseAlarms: string[]
  unverified: string[]
  changed: string[]
  pass: boolean
}

type Planted = Expected['gaps'][number]

export function fits(gap: Pick<Gap, 'type' | 'evidence'>, planted: Planted): boolean {
  const cited = new Set(gap.evidence.map(canonicalId))
  return gap.type === planted.type && planted.evidence.every((side) => side.some((id) => cited.has(canonicalId(id))))
}

/** Maximum one-to-one matching, so the order of the gaps cannot change the score. */
export function match(gaps: readonly Gap[], planted: readonly Planted[]): Map<number, number> {
  const gapOf = new Map<number, number>()
  const assign = (g: number, tried: Set<number>): boolean => {
    const gap = gaps[g]
    if (!gap) return false
    for (const [p, item] of planted.entries()) {
      if (tried.has(p) || !fits(gap, item)) continue
      tried.add(p)
      const holder = gapOf.get(p)
      if (holder === undefined || assign(holder, tried)) {
        gapOf.set(p, g)
        return true
      }
    }
    return false
  }
  gaps.forEach((_, g) => assign(g, new Set()))
  return gapOf
}

/** Checks everything a run publishes against the sources again. Returns IDs, never text. */
export function unverifiedItems(run: Run, sources: Sources, records: Records): string[] {
  const bad: string[] = []
  const units = new Map(sources.units.map((u) => [u.id, u]))
  const ids = [...run.statements.map((s) => s.id), ...run.gaps.map((g) => g.id)]
  if (new Set(ids).size !== ids.length) bad.push('repeated ID')
  for (const s of run.statements) if (statementProblem(s, units)) bad.push(s.id)
  for (const saved of run.checks) {
    const parsed = parseCheckId(saved.id)
    const quotes = saved.statements.map((id) => run.statements.find((s) => s.id === id)?.quote)
    if (!parsed || saved.name !== parsed.name || quotes.length === 0 || quotes.some((q) => q === undefined || unsupportedParam(saved.name, saved.params, q))) {
      bad.push(saved.id)
      continue
    }
    const { total, violations, missing, recordIds } = runCheck(records, parsed.name, parsed.params)
    const same = saved.total === total && saved.violations === violations && saved.missing === missing && saved.recordIds.join() === recordIds.join()
    if (!same || canonicalId(saved.id) !== canonicalId(`check:${saved.name}:${saved.params.join(',')}`)) bad.push(saved.id)
  }
  const facts = { sources, records, statements: run.statements, checks: run.checks }
  for (const gap of run.gaps) {
    if (gapProblem(gap, facts) || evidenceOf(gap, run.statements).join() !== gap.evidence.join()) bad.push(gap.id)
  }
  return bad
}

export function scoreRun(run: Run, expected: Expected, sources: Sources, records: Records, hashes: Manifest['hashes']): Score {
  const matched = match(run.gaps, expected.gaps)
  const used = new Set(matched.values())
  const found = [...matched].sort(([a], [b]) => a - b).map(([p, g]) => ({ expected: expected.gaps[p]?.id ?? '', gap: run.gaps[g]?.id ?? '' }))
  const missed = expected.gaps.filter((_, p) => !matched.has(p)).map((g) => g.id)
  const falseAlarms = run.gaps.filter((_, g) => !used.has(g)).map((g) => g.id)
  const unverified = unverifiedItems(run, sources, records)
  const changed = (['prompts', 'pipeline', 'inputs'] as const).filter((k) => hashes[k] !== run.manifest.hashes[k])
  const pass = found.length >= PASS.found && falseAlarms.length <= PASS.falseAlarms && unverified.length === 0 && changed.length === 0
  return { planted: expected.gaps.length, found, missed, falseAlarms, unverified, changed, pass }
}
