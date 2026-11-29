import { columnState, parseCheckId, runCheck, showsViolation, type Records } from './records.ts'
import { GAP_TYPES, type GapType, type Expected, type Sources } from './types.ts'

export const PLANTED_GAPS = 15
export const LOOK_ALIKES = 8
export const MIN_REFUNDS = 150
export const MAX_REFUNDS = 300

const sop = (id: string): boolean => id.startsWith('sop-')
const person = (id: string): boolean => id.startsWith('int-')
const statement = (id: string): boolean => sop(id) || person(id)
const check = (id: string): boolean => parseCheckId(id) !== null

/** What each side of a planted gap may cite, from the spec's evidence table. */
const SIDES: Record<GapType, ((id: string) => boolean)[]> = {
  sop_vs_people: [sop, person],
  sop_vs_records: [sop, (id) => check(id) || id.startsWith('refunds:')],
  people_vs_people: [person, person],
  no_sop: [person],
  no_owner: [statement, (id) => id.startsWith('meta:owner:')],
  data_not_recorded: [statement, (id) => id.startsWith('meta:column:') || check(id)],
  system_unsupported: [statement, (id) => id === 'meta:status' || check(id)],
}

function shapeProblem(gap: Expected['gaps'][number], sources: Sources, records?: Records): string | null {
  const rules = SIDES[gap.type]
  const fits = (order: typeof rules): boolean => order.every((rule, i) => gap.evidence[i]?.every(rule) === true)
  if (gap.evidence.length !== rules.length || !(fits(rules) || fits([...rules].reverse()))) return 'evidence does not fit the type'
  const ids = gap.evidence.flat()
  if (gap.type === 'people_vs_people' && new Set(ids.map((id) => id.split(':')[0])).size < 2) return 'evidence is from one interview'
  if (gap.type === 'no_owner' && !ids.some((id) => sources.company.steps.some((s) => s.ownerRole === null && id === `meta:owner:${s.id}`))) return 'the step has an owner'
  if (!records) return null
  if (gap.type === 'data_not_recorded') {
    const columns = ids.filter((id) => id.startsWith('meta:column:')).map((id) => id.slice('meta:column:'.length))
    if (!columns.some((c) => columnState(records, c) !== 'used')) return 'the column is recorded'
  }
  if (gap.type === 'sop_vs_records') {
    const shows = ids.flatMap((id) => parseCheckId(id) ?? []).map((c) => showsViolation(runCheck(records, c.name, c.params)))
    if (!shows.some(Boolean)) return 'cites no record check with a violation'
    if (!shows.every(Boolean)) return 'cites a check with no violations'
  }
  return null
}

/** Problems name locations only, never text from the files. */
export function expectedProblems(expected: Expected, sources: Sources, records?: Records): string[] {
  const problems: string[] = []
  if (expected.gaps.length !== PLANTED_GAPS) problems.push(`expected.json: ${expected.gaps.length} gaps, not ${PLANTED_GAPS}`)
  if (expected.lookAlikes.length !== LOOK_ALIKES) problems.push(`expected.json: ${expected.lookAlikes.length} look-alikes, not ${LOOK_ALIKES}`)
  for (const type of GAP_TYPES) {
    if (!expected.gaps.some((g) => g.type === type)) problems.push(`expected.json: no gap of type ${type}`)
  }
  const ids = [...expected.gaps, ...expected.lookAlikes].map((e) => e.id)
  if (new Set(ids).size !== ids.length) problems.push('expected.json: duplicate ID')

  const unitIds = new Set(sources.units.map((u) => u.id))
  const steps = new Set(sources.company.steps.map((s) => s.id))
  const known = (id: string): boolean => {
    if (/^(sop|int)-/.test(id)) return unitIds.has(id)
    if (id.startsWith('meta:owner:')) return steps.has(id.slice('meta:owner:'.length))
    if (id.startsWith('refunds:')) return !records || records.refunds.some((r) => `refunds:${r.id}` === id)
    return id === 'meta:status' || /^meta:column:[a-z][a-z0-9_]*$/.test(id) || parseCheckId(id) !== null
  }
  const lists = [
    ...expected.gaps.map((e, i) => ({ at: `gaps.${i}`, e })),
    ...expected.lookAlikes.map((e, i) => ({ at: `lookAlikes.${i}`, e })),
  ]
  for (const { at, e } of lists) {
    e.evidence.forEach((side, s) => side.forEach((id, n) => {
      if (!known(id)) problems.push(`expected.json: ${at}.evidence.${s}.${n} is not a known ID`)
    }))
  }
  if (records) {
    const count = records.refunds.length
    if (count < MIN_REFUNDS || count > MAX_REFUNDS) problems.push(`export.sql: ${count} refunds, not ${MIN_REFUNDS} to ${MAX_REFUNDS}`)
  }
  expected.gaps.forEach((gap, i) => {
    const problem = shapeProblem(gap, sources, records)
    if (problem) problems.push(`expected.json: gaps.${i} ${problem}`)
  })
  const roles = sources.company.roles.map((r) => r.toLowerCase())
  for (const [doc, speaker] of Object.entries(sources.speakers)) {
    if (!roles.includes(speaker.replace(/ [A-Z]$/, '').toLowerCase())) problems.push(`${doc}: the speaker is not a listed role`)
  }
  return problems
}
