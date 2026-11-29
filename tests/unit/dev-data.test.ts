import { describe, expect, test } from 'vitest'
import { loadExpected, loadSources } from '../../src/shared/parse.ts'
import { loadRecords, parseCheckId, runCheck, type Cell } from '../../src/shared/records.ts'
import { expectedProblems } from '../../src/shared/validate.ts'

const dir = 'data/dev'
const sources = loadSources(dir)
const expected = loadExpected(dir)
const records = loadRecords(dir)
const violations = (id: string): number => {
  const check = parseCheckId(id)
  if (!check) throw new Error(id)
  return runCheck(records, check.name, check.params).violations
}
const checksOf = (items: { evidence: string[][] }[]): string[] => items.flatMap((e) => e.evidence.flat()).filter((id) => id.startsWith('check:'))

test('the dev set is complete', () => {
  expect(expectedProblems(expected, sources, records)).toEqual([])
})

describe('records', () => {
  test.each(checksOf(expected.gaps))('%s finds the planted violations', (id) => {
    expect(violations(id)).toBeGreaterThan(0)
  })
  test.each(checksOf(expected.lookAlikes))('%s finds nothing', (id) => {
    expect(violations(id)).toBe(0)
  })
  test('rows sit exactly on each limit', () => {
    const at = (id: string) => records.refunds.find((r) => r.id === id)
    const listed = (check: string): string[] => {
      const parsed = parseCheckId(check)
      return parsed ? runCheck(records, parsed.name, parsed.params).recordIds : []
    }
    const amounts: Cell[] = ['R-0028', 'R-0029', 'R-0030'].map((id) => at(id)?.amount_cents ?? null)
    expect(amounts).toEqual([10000, 10000, 10000])
    expect(listed('check:approval_limit:10000,Operations manager')).not.toContain('refunds:R-0028')
    expect(listed('check:refund_window:30')).not.toContain('refunds:R-0052')
    expect(listed('check:refund_window:29')).toContain('refunds:R-0052')
    expect(listed('check:processing_time:7')).not.toContain('refunds:R-0120')
    expect(listed('check:processing_time:6')).toContain('refunds:R-0120')
  })
})

test('no personal names: every speaker is a role with an optional letter', () => {
  for (const speaker of Object.values(sources.speakers)) {
    expect(sources.company.roles).toContain(speaker.replace(/ [A-Z]$/, ''))
  }
})
