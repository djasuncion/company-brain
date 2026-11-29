import { describe, expect, test } from 'vitest'
import { evidenceOf, gapProblem, numbersIn, quoteIsInSource, statementProblem, unsupportedParam, validateGaps, type Candidate, type Facts } from '../../src/pipeline/validate.ts'
import { recordsFromSql, runCheck } from '../../src/shared/records.ts'
import type { Unit } from '../../src/shared/types.ts'

const records = recordsFromSql(`
  CREATE TABLE orders(id, payment_method); INSERT INTO orders VALUES ('O-1', 'Card');
  CREATE TABLE refunds(id, order_id, amount_cents, reason, method, approved_by_role);
  INSERT INTO refunds VALUES ('R-1', 'O-1', 20000, NULL, 'Card', 'Support lead');
  CREATE TABLE system_statuses(status); INSERT INTO system_statuses VALUES ('Requested');`)
const st = (id: string, source: string, quote = 'q') => ({ id, source, topic: 't', claim: 'c', quote })
const facts: Facts = {
  records,
  sources: { company: { name: 'X', demo: true, roles: ['a'], steps: [{ id: 'inspection', ownerRole: null }, { id: 'payment', ownerRole: 'a' }] }, units: [], speakers: {} },
  statements: [st('s1', 'sop-1:S1'), st('s2', 'int-1:L2'), st('s3', 'int-2:L4'), st('s4', 'int-1:L6'), st('s5', 'sop-2:S4', 'set the status to  Escalated')],
  checks: [runCheck(records, 'approval_limit', ['10000', 'Manager']), runCheck(records, 'method_match', []), runCheck(records, 'field_exists', ['photo_url'])],
}
const gap = (type: Candidate['type'], change: Partial<Candidate> = {}): Candidate => ({ type, rule: 'r', summary: 's', statements: [], checks: [], meta: [], neededStatus: null, ...change })
const approval = 'check:approval_limit:10000,manager'

describe('quotes', () => {
  const units = new Map<string, Unit>([
    ['sop-1:S1', { kind: 'sop', id: 'sop-1:S1', doc: 'sop-1', title: 'T', text: 'Over $100\n needs a manager.' }],
    ['int-1:L1', { kind: 'line', id: 'int-1:L1', doc: 'int-1', speaker: 'A', who: 'Q', text: 'Who decides?' }],
  ])
  test('only whitespace may differ', () => {
    expect(quoteIsInSource('over $100', 'Over $100')).toBe(false)
    expect(quoteIsInSource('Over  $100 needs', 'Over $100\n needs a manager.')).toBe(true)
    expect(quoteIsInSource(' ', 'x')).toBe(false)
  })
  test.each([
    ['sop-1:S1', 'needs a manager', null],
    ['sop-1:S1', 'needs a director', 'quote is not in the source'],
    ['int-1:L1', 'Who decides?', 'quotes a question'],
    ['sop-9:S1', 'x', 'unknown source'],
  ])('%s "%s"', (source, quote, problem) => {
    expect(statementProblem({ source, quote }, units)).toBe(problem)
  })
})

describe('numeric parameters', () => {
  test('reads digits, words and weeks', () => {
    expect(numbersIn('$1,250.50 or thirty days')).toEqual([1250.5, 30])
    expect(numbersIn('two weeks')).toEqual([14, 2])
    expect(numbersIn('a week')).toEqual([7])
    expect(numbersIn('a manager')).toEqual([])
  })
  test('a limit must be in the quote', () => {
    expect(unsupportedParam('approval_limit', ['10000', 'Manager'], 'over $100 needs')).toBe(false)
    expect(unsupportedParam('approval_limit', ['25000', 'Manager'], 'over $100 needs')).toBe(true)
    expect(unsupportedParam('refund_window', ['14'], 'within two weeks')).toBe(false)
    expect(unsupportedParam('refund_window', ['30'], 'within two weeks')).toBe(true)
    expect(unsupportedParam('method_match', [], 'original method')).toBe(false)
  })
})

describe('evidence rules', () => {
  test.each([
    ['sop and interview', gap('sop_vs_people', { statements: ['s1', 's2'] })],
    ['sop and violation', gap('sop_vs_records', { statements: ['s1'], checks: ['check:approval_limit:10000, Manager'] })],
    ['two interviews', gap('people_vs_people', { statements: ['s2', 's3'] })],
    ['interview only', gap('no_sop', { statements: ['s2'] })],
    ['no owner', gap('no_owner', { statements: ['s1'], meta: ['meta:owner:inspection'] })],
    ['missing column', gap('data_not_recorded', { statements: ['s1'], meta: ['meta:column:photo_url'] })],
    ['empty column', gap('data_not_recorded', { statements: ['s1'], meta: ['meta:column:reason'] })],
    ['missing status', gap('system_unsupported', { statements: ['s5'], meta: ['meta:status'], neededStatus: 'escalated' })],
  ])('accepts: %s', (_, candidate) => {
    expect(gapProblem(candidate, facts)).toBeNull()
  })
  test.each([
    ['cites no statement', gap('no_owner', { meta: ['meta:owner:inspection'] })],
    ['unknown statement', gap('sop_vs_people', { statements: ['s1', 's99'] })],
    ['not run', gap('sop_vs_records', { statements: ['s1'], checks: ['check:refund_window:30'] })],
    ['unknown metadata', gap('no_owner', { statements: ['s1'], meta: ['meta:owner:nothing'] })],
    ['needs an interview', gap('sop_vs_people', { statements: ['s1'] })],
    ['needs an SOP', gap('sop_vs_people', { statements: ['s2'] })],
    ['needs an SOP', gap('sop_vs_records', { statements: ['s2'], checks: [approval] })],
    ['with a violation', gap('sop_vs_records', { statements: ['s1'], checks: ['check:method_match'] })],
    ['with a violation', gap('sop_vs_records', { statements: ['s1'], checks: ['check:field_exists:photo_url'] })],
    ['two interviews', gap('people_vs_people', { statements: ['s2', 's4'] })],
    ['needs an interview', gap('no_sop', { statements: ['s1'] })],
    ['cites an SOP', gap('no_sop', { statements: ['s2', 's1'] })],
    ['without an owner', gap('no_owner', { statements: ['s1'], meta: ['meta:owner:payment'] })],
    ['missing or empty', gap('data_not_recorded', { statements: ['s1'], meta: ['meta:column:method'] })],
    ['status list', gap('system_unsupported', { statements: ['s5'], neededStatus: 'Escalated' })],
    ['names no status', gap('system_unsupported', { statements: ['s5'], meta: ['meta:status'] })],
    ['status exists', gap('system_unsupported', { statements: ['s5'], meta: ['meta:status'], neededStatus: 'requested' })],
    ['not in a cited quote', gap('system_unsupported', { statements: ['s1'], meta: ['meta:status'], neededStatus: 'Escalated' })],
  ])('rejects: %s', (problem, candidate) => {
    expect(gapProblem(candidate, facts)).toContain(problem)
  })
})

test('evidence uses source IDs and one form of each check', () => {
  expect(evidenceOf(gap('sop_vs_records', { statements: ['s1', 's1'], checks: ['check:approval_limit:10000, MANAGER'] }), facts.statements)).toEqual([approval, 'sop-1:S1'])
})

test('duplicates are removed and every rejection is logged', () => {
  const result = validateGaps([
    gap('people_vs_people', { statements: ['s2', 's3'] }),
    gap('people_vs_people', { statements: ['s3', 's2'] }),
    gap('no_sop', { statements: ['s2'] }),
    gap('no_sop', { statements: ['s1'] }),
  ], facts)
  expect(result.gaps.map((g) => [g.id, g.type])).toEqual([['gap-01', 'people_vs_people'], ['gap-02', 'no_sop']])
  expect(result.rejected.map((r) => r.problem)).toEqual(['duplicate', 'needs an interview statement'])
})
