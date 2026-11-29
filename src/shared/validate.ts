import { GAP_TYPES, type Expected, type Sources } from './types.ts'

export const PLANTED_GAPS = 15
export const LOOK_ALIKES = 8

/** Problems name locations only, never text from the files. */
export function expectedProblems(expected: Expected, sources: Sources): string[] {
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
    return id === 'meta:status' || /^meta:column:[a-z_]+$/.test(id) || /^refunds:\S+$/.test(id) || /^check:[a-z_]+:/.test(id)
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
  return problems
}
