import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { hashPaths } from '../../src/shared/hash.ts'
import { recordsFromSql, runCheck } from '../../src/shared/records.ts'
import type { Gap, Run } from '../../src/shared/run.ts'
import type { Expected, Sources } from '../../src/shared/types.ts'
import { fits, match, scoreRun } from '../../src/score/score.ts'

const records = recordsFromSql(`
  CREATE TABLE orders(id, payment_method);
  CREATE TABLE refunds(id, order_id, amount_cents, approved_by_role); INSERT INTO refunds VALUES ('R-1', 'O-1', 20000, 'Lead'), ('R-2', 'O-1', 10000, 'Lead');
  CREATE TABLE system_statuses(status);`)
const line = (n: number) => ({ kind: 'line' as const, id: `int-1:L${n}`, doc: 'int-1', speaker: 'A', who: 'A' as const, text: `answer ${n}` })
const sources: Sources = {
  company: { name: 'X', demo: true, roles: ['a'], steps: [{ id: 'pay', ownerRole: null }] },
  units: [...Array.from({ length: 30 }, (_, i) => line(i + 1)), { kind: 'sop', id: 'sop-1:S1', doc: 'sop-1', title: '', text: 'Over $100 ask.' }],
  speakers: {},
}
const hashes = { prompts: 'a', pipeline: 'b', inputs: 'c' }
const gap = (n: number): Gap => ({ id: `gap-${n}`, type: 'no_sop', rule: 'r', summary: 's', statements: [`st-${n}`], checks: [], meta: [], neededStatus: null, evidence: [`int-1:L${n}`] })
const expected: Expected = {
  gaps: Array.from({ length: 15 }, (_, i) => ({ id: `G${i + 1}`, type: 'no_sop' as const, summary: 's', evidence: [[`int-1:L${i + 1}`]] })),
  lookAlikes: [],
}
const statements = [
  ...Array.from({ length: 30 }, (_, i) => ({ id: `st-${i + 1}`, source: `int-1:L${i + 1}`, topic: 't', claim: 'c', quote: `answer ${i + 1}` })),
  { id: 'st-sop', source: 'sop-1:S1', topic: 't', claim: 'c', quote: 'Over $100' },
]
const run = (found: number, alarms: number, change: Partial<Run> = {}): Run => ({
  manifest: { set: 'dev', date: 'd', commit: 'c', model: 'm', claudeCode: 'v', calls: 1, hashes },
  statements,
  notCheckable: [],
  checks: [{ ...runCheck(records, 'approval_limit', ['10000', 'Manager']), statements: ['st-sop'] }],
  gaps: [...Array.from({ length: found }, (_, i) => gap(i + 1)), ...Array.from({ length: alarms }, (_, i) => gap(i + 16))],
  questions: [],
  rejected: [],
  ...change,
})
const score = (r: Run, h = hashes) => scoreRun(r, expected, sources, records, h)

describe('pass marks', () => {
  test.each([[15, 0, true], [12, 3, true], [11, 0, false], [15, 4, false], [12, 4, false], [0, 0, false]])('%i found, %i false alarms', (found, alarms, pass) => {
    const result = score(run(found, alarms))
    expect([result.found.length, result.falseAlarms.length, result.missed.length, result.pass]).toEqual([found, alarms, 15 - found, pass])
  })
})

describe('matching', () => {
  const planted = (id: string, ...evidence: string[][]) => ({ id, type: 'sop_vs_people' as const, summary: 's', evidence })
  const reported = (id: string, ...evidence: string[]): Gap => ({ ...gap(1), id, type: 'sop_vs_people', evidence })
  test('needs the type and one accepted ID on every side', () => {
    const p = planted('G1', ['sop-1:S1'], ['int-1:L1', 'int-2:L2'])
    expect(fits(reported('g', 'sop-1:S1', 'int-2:L2', 'int-9:L9'), p)).toBe(true)
    expect(fits(reported('g', 'sop-1:S1'), p)).toBe(false)
    expect(fits({ ...reported('g', 'sop-1:S1', 'int-1:L1'), type: 'no_sop' }, p)).toBe(false)
  })
  test('a check matches however its ID is written', () => {
    expect(fits(reported('g', 'check:approval_limit:10000,manager'), planted('G', ['check:approval_limit:10000,Manager']))).toBe(true)
  })
  test('finds the largest matching in either order', () => {
    const both = planted('G1', ['a:1', 'a:2'])
    const one = planted('G2', ['a:1'])
    const flexible = reported('x', 'a:1')
    const narrow = reported('y', 'a:2')
    for (const gaps of [[flexible, narrow], [narrow, flexible]]) {
      expect(match(gaps, [both, one]).size).toBe(2)
      expect(match(gaps, [one, both]).size).toBe(2)
    }
  })
  test('a second report of the same gap is a false alarm', () => {
    const result = score(run(15, 0, { gaps: [...run(15, 0).gaps, { ...gap(1), id: 'again' }] }))
    expect(result.falseAlarms).toEqual(['again'])
  })
})

describe('verification', () => {
  test('a changed hash fails the run', () => {
    expect(score(run(15, 0), { ...hashes, prompts: 'z' })).toMatchObject({ changed: ['prompts'], pass: false })
  })
  test.each([
    ['an invented quote', { statements: statements.map((s) => (s.id === 'st-3' ? { ...s, quote: 'invented' } : s)) }, 'st-3'],
    ['a changed count', { checks: [{ ...run(0, 0).checks[0]!, violations: 2 }] }, 'check:approval_limit:10000,Manager'],
    ['a changed record list', { checks: [{ ...run(0, 0).checks[0]!, recordIds: ['refunds:R-2'] }] }, 'check:approval_limit:10000,Manager'],
    ['a parameter not in the quote', { checks: [{ ...runCheck(records, 'approval_limit', ['5000', 'Manager']), statements: ['st-sop'] }] }, 'check:approval_limit:5000,Manager'],
    ['a check without a statement', { checks: [{ ...run(0, 0).checks[0]!, statements: [] }] }, 'check:approval_limit:10000,Manager'],
    ['a gap without its evidence', { gaps: [...run(14, 0).gaps, { ...gap(15), evidence: ['int-1:L15', 'int-1:L14'] }] }, 'gap-15'],
  ] as [string, Partial<Run>, string][])('%s fails the run', (_, change, id) => {
    const result = score(run(15, 0, change))
    expect(result.unverified).toContain(id)
    expect(result.pass).toBe(false)
  })
})

test('hashes ignore line endings and notice any other change', () => {
  const root = mkdtempSync(join(tmpdir(), 'cb-'))
  try {
    mkdirSync(join(root, 'p'))
    writeFileSync(join(root, 'p/a.md'), 'one\ntwo\n')
    const before = hashPaths(root, ['p'])
    writeFileSync(join(root, 'p/a.md'), 'one\r\ntwo\r\n')
    expect(hashPaths(root, ['p'])).toBe(before)
    writeFileSync(join(root, 'p/a.md'), 'one\ntwo!\n')
    expect(hashPaths(root, ['p'])).not.toBe(before)
    writeFileSync(join(root, 'p/a.md'), 'one\ntwo\n')
    writeFileSync(join(root, 'p/b.md'), '')
    expect(hashPaths(root, ['p'])).not.toBe(before)
  } finally {
    rmSync(root, { recursive: true })
  }
})
