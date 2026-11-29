import { existsSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { calendarDays, canonicalId, cleanParams, columnState, parseCheckId, recordsFromSql, runCheck, utcMs, type CheckName, type Row } from '../../src/shared/records.ts'

const COLUMNS = 'id, order_id, amount_cents, reason, status, method, requested_at, requested_by_role, approved_at, approved_by_role, inspected_at, completed_at, completed_by_role'
const base: Row = {
  id: 'R-1', order_id: 'O-1', amount_cents: 5000, reason: 'damaged', status: 'done', method: 'card',
  requested_at: '2026-01-10T09:00:00Z', requested_by_role: 'Support agent', approved_at: '2026-01-11T09:00:00Z',
  approved_by_role: 'Manager', inspected_at: '2026-01-11T08:00:00Z', completed_at: '2026-01-12T09:00:00Z', completed_by_role: 'Finance clerk',
}
const value = (v: unknown): string => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v)}'`)
function records(...changes: Partial<Row>[]) {
  const rows = changes.map((change, i) => `(${Object.values({ ...base, id: `R-${i + 1}`, ...change }).map(value).join(',')})`)
  return recordsFromSql(`
    CREATE TABLE orders(id, delivered_at, amount_cents, payment_method);
    INSERT INTO orders VALUES ('O-1', '2026-01-01T23:59:00Z', 9000, 'Card'), ('O-2', NULL, 100, NULL);
    CREATE TABLE refunds(${COLUMNS});
    INSERT INTO refunds VALUES ${rows.join(',')};
    CREATE TABLE system_statuses(status);
    INSERT INTO system_statuses VALUES ('Requested'), ('done');`)
}
const run = (name: CheckName, params: string[], ...changes: Partial<Row>[]) => {
  const r = runCheck(records(...changes), name, params)
  return [r.total, r.violations, r.missing, r.recordIds.join()]
}

describe('checks', () => {
  test('approval_limit: exactly the limit passes, no approver is a violation', () => {
    expect(run('approval_limit', ['10000', 'manager'],
      { amount_cents: 9999, approved_by_role: 'Support agent' },
      { amount_cents: 10000, approved_by_role: 'Support agent' },
      { amount_cents: 10001, approved_by_role: 'Support agent' },
      { amount_cents: 10001, approved_by_role: null },
      { amount_cents: 10001 },
      { amount_cents: null })).toEqual([6, 2, 1, 'refunds:R-3,refunds:R-4'])
  })
  test('refund_window counts calendar days in UTC', () => {
    expect(run('refund_window', ['30'],
      { requested_at: '2026-01-30T00:00:00Z' },
      { requested_at: '2026-01-31T23:59:59Z' },
      { requested_at: '2026-02-01T00:00:00Z' },
      { requested_at: null },
      { order_id: 'O-2' },
      { order_id: 'O-none' })).toEqual([6, 1, 3, 'refunds:R-3'])
  })
  test('processing_time', () => {
    expect(run('processing_time', ['5'],
      { completed_at: '2026-01-14T00:00:00Z' },
      { completed_at: '2026-01-15T23:59:59Z' },
      { completed_at: '2026-01-16T00:00:00Z' },
      { completed_at: null })).toEqual([4, 1, 1, 'refunds:R-3'])
  })
  test('required_field: empty is the violation', () => {
    expect(run('required_field', ['reason'], {}, { reason: null }, { reason: '' }, { reason: '  ' })).toEqual([4, 3, 0, 'refunds:R-2,refunds:R-3,refunds:R-4'])
  })
  test('method_match ignores letter case and missing values', () => {
    expect(run('method_match', [], {}, { method: 'store_credit' }, { method: null }, { order_id: 'O-2' })).toEqual([4, 1, 2, 'refunds:R-2'])
  })
  test('step_order: the same time passes', () => {
    expect(run('step_order', ['approved_at', 'completed_at'],
      {}, { completed_at: base.approved_at! }, { completed_at: '2026-01-11T08:59:59Z' }, { approved_at: null })).toEqual([4, 1, 1, 'refunds:R-3'])
  })
  test('allowed_role', () => {
    expect(run('allowed_role', ['completed_by_role', 'finance clerk'], {}, { completed_by_role: 'Manager' }, { completed_by_role: null })).toEqual([3, 1, 1, 'refunds:R-2'])
  })
  test('status_supported and field_exists', () => {
    expect(run('status_supported', ['requested'], {})).toEqual([2, 0, 0, ''])
    expect(run('status_supported', ['escalated'], {})).toEqual([2, 1, 0, ''])
    expect(run('field_exists', ['reason'], {})).toEqual([17, 0, 0, ''])
    expect(run('field_exists', ['photo_url'], {})).toEqual([17, 1, 0, ''])
  })
})

describe('parameters and IDs', () => {
  test.each([
    ['approval_limit', ['100.50', 'Manager']],
    ['approval_limit', ['-1', 'Manager']],
    ['approval_limit', ['100']],
    ['refund_window', ['thirty']],
    ['required_field', ['reason; DROP TABLE refunds']],
    ['step_order', ['reason', 'completed_at']],
    ['allowed_role', ['method', 'Manager']],
    ['method_match', ['x']],
  ] as [CheckName, string[]][])('%s refuses %j', (name, params) => {
    expect(cleanParams(name, params)).toBeNull()
    expect(() => runCheck(records({}), name, params)).toThrow()
  })
  test('IDs are read in both forms and compared in one', () => {
    expect(parseCheckId('check:method_match')).toEqual({ name: 'method_match', params: [] })
    expect(parseCheckId('check:drop_table:1')).toBeNull()
    expect(canonicalId('check:method_match')).toBe(canonicalId('check:method_match:'))
    expect(canonicalId('check:approval_limit:010000, Manager')).toBe(canonicalId('check:approval_limit:10000,manager'))
    expect(canonicalId('sop-1:S2')).toBe('sop-1:S2')
  })
})

describe('loading', () => {
  test('the database itself is not reachable after loading', () => {
    expect(Object.values(records({})).some((v) => typeof v === 'object' && 'exec' in v)).toBe(false)
  })
  test.each(["SELECT 1;ATTACH 'x.db' AS x;", "/**/ATTACH 'x.db' AS x;", "SELECT 1;VACUUM INTO 'x.db';"])('cannot reach other files: %s', (sql) => {
    expect(() => recordsFromSql(sql)).toThrow('does not load')
    expect(existsSync('x.db')).toBe(false)
  })
  test('text that mentions a command is data', () => {
    expect(records({ reason: 'bad\nVacuum broke' }).refunds).toHaveLength(1)
  })
  test('column names from the file are not printed', () => {
    const sql = `CREATE TABLE orders(id); CREATE TABLE refunds(id, "SECRET_at"); INSERT INTO refunds VALUES ('R', 'x'); CREATE TABLE system_statuses(status);`
    expect(() => recordsFromSql(sql)).toThrow('column 1 is not an ISO')
    expect(() => recordsFromSql(sql.replace('SECRET_at', 'AMOUNT_CENTS'))).toThrow('must be lower case')
  })
  test('blank text is missing, not a violation', () => {
    expect(run('method_match', [], { method: ' ' })).toEqual([1, 0, 1, ''])
    expect(run('allowed_role', ['completed_by_role', 'Manager'], { completed_by_role: ' ' })).toEqual([1, 0, 1, ''])
  })
  test('an absent column cannot show a violation', () => {
    const r = recordsFromSql("CREATE TABLE orders(id); CREATE TABLE refunds(id, amount_cents); INSERT INTO refunds VALUES ('R-1', 20000); CREATE TABLE system_statuses(status);")
    expect(runCheck(r, 'approval_limit', ['10000', 'Manager'])).toMatchObject({ violations: 0, missing: 1 })
    expect(runCheck(r, 'required_field', ['inspected_at'])).toMatchObject({ violations: 0, missing: 1 })
  })
  test.each([{ amount_cents: '10000' }, { id: 7 }, { id: null }])('refuses %j', (change) => {
    expect(() => records(change)).toThrow()
  })
  test.each([
    ['cents', { amount_cents: 10.5 }],
    ['ISO', { requested_at: '10/01/2026' }],
    ['ISO', { requested_at: '2026-02-30' }],
    ['ISO', { requested_at: '2026-01-10T09:00:00+02:00' }],
  ] as [string, Partial<Row>][])('refuses a value that is not valid (%s)', (message, change) => {
    expect(() => records(change)).toThrow(message)
  })
  test('refuses repeated refund IDs, other files and broken SQL', () => {
    expect(() => records({ id: 'R-9' }, { id: 'R-9' })).toThrow('repeated')
    expect(() => recordsFromSql('CREATE TABL')).toThrow('does not load')
  })
  test('days across a month and a year end', () => {
    expect(calendarDays('2025-12-31T23:59:59Z', '2026-01-01T00:00:00Z')).toBe(1)
    expect(calendarDays('2024-02-28', '2024-03-01')).toBe(2)
    expect(utcMs('2026-01-01T00:00Z')).toBe(Date.UTC(2026, 0, 1))
  })
  test('column states', () => {
    const r = records({ reason: null }, { reason: '' })
    expect([columnState(r, 'reason'), columnState(r, 'method'), columnState(r, 'photo_url'), columnState(r, 'payment_method')]).toEqual(['empty', 'used', 'missing', 'used'])
  })
})
