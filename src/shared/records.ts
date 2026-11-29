import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { constants, DatabaseSync } from 'node:sqlite'
import { DataError } from './parse.ts'

export const ORDER_COLUMNS = ['id', 'delivered_at', 'amount_cents', 'payment_method'] as const
export const REFUND_COLUMNS = [
  'id', 'order_id', 'amount_cents', 'reason', 'status', 'method',
  'requested_at', 'requested_by_role', 'approved_at', 'approved_by_role',
  'inspected_at', 'completed_at', 'completed_by_role',
] as const

export type Cell = string | number | null
export type Row = Record<string, Cell>
export type Records = {
  orders: Row[]
  refunds: Row[]
  orderColumns: string[]
  refundColumns: string[]
  statuses: string[]
}

const KNOWN: readonly string[] = [...ORDER_COLUMNS, ...REFUND_COLUMNS, 'status']

function readTable(db: DatabaseSync, table: string): { columns: string[]; rows: Row[] } {
  const columns = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((c) => String(c.name))
  if (columns.length === 0) throw new DataError('export.sql', `no table ${table}`)
  // Column names come from the file, so an unknown one is named by its position only.
  const label = (column: string): string => (KNOWN.includes(column) ? column : `column ${columns.indexOf(column)}`)
  for (const column of columns) {
    if (!KNOWN.includes(column) && KNOWN.includes(column.toLowerCase())) throw new DataError('export.sql', `${table}: ${label(column)} must be lower case`)
  }
  const rows = db.prepare(`SELECT * FROM ${table}`).all().map((raw, index) => {
    const row: Row = {}
    for (const column of columns) {
      const value = raw[column]
      if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) row[column] = null
      else if (typeof value === 'number' || typeof value === 'string') row[column] = value
      else throw new DataError('export.sql', `${table} row ${index}: unsupported value in ${label(column)}`)
      const cell = row[column]
      if (cell === null || cell === undefined) continue
      if (column === 'amount_cents' && !Number.isSafeInteger(cell)) throw new DataError('export.sql', `${table} row ${index}: ${label(column)} is not integer cents`)
      if (column.endsWith('_at') && utcMs(cell) === null) throw new DataError('export.sql', `${table} row ${index}: ${label(column)} is not an ISO UTC date`)
    }
    return row
  })
  return { columns, rows }
}

export function loadRecords(dir: string): Records {
  let sql: string
  try {
    sql = readFileSync(join(dir, 'export.sql'), 'utf8')
  } catch {
    throw new DataError('export.sql', 'missing or unreadable')
  }
  return recordsFromSql(sql)
}

export function recordsFromSql(sql: string): Records {
  const db = new DatabaseSync(':memory:')
  // Without this, ATTACH and VACUUM INTO could read and write files.
  db.setAuthorizer((action) => (action === constants.SQLITE_ATTACH || action === constants.SQLITE_DETACH ? constants.SQLITE_DENY : constants.SQLITE_OK))
  try {
    db.exec(sql)
  } catch {
    throw new DataError('export.sql', 'does not load')
  }
  db.exec('PRAGMA query_only = ON')
  const orders = readTable(db, 'orders')
  const refunds = readTable(db, 'refunds')
  const statusTable = readTable(db, 'system_statuses')
  if (!statusTable.columns.includes('status')) throw new DataError('export.sql', 'system_statuses has no status column')
  const statuses = statusTable.rows.map((r) => String(r.status ?? '')).filter(Boolean)
  for (const [name, table] of [['refund', refunds], ['order', orders]] as const) {
    const ids = table.rows.map((r) => r.id)
    if (ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) throw new DataError('export.sql', `${name} IDs are missing, repeated or not text`)
  }
  return { orders: orders.rows, refunds: refunds.rows, orderColumns: orders.columns, refundColumns: refunds.columns, statuses }
}

/** Accepts ISO dates and date-times in UTC only. */
export function utcMs(value: Cell): number | null {
  const text = typeof value === 'string' ? value : ''
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)Z?)?$/.exec(text)
  if (!match) return null
  const ms = Date.parse(`${match[1]}T${match[2] ?? '00:00'}Z`)
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== match[1] ? null : ms
}

const DAY = 86_400_000
export function calendarDays(from: Cell, to: Cell): number | null {
  const a = utcMs(from)
  const b = utcMs(to)
  return a === null || b === null ? null : Math.floor(b / DAY) - Math.floor(a / DAY)
}

export type CheckName = keyof typeof CATALOG
export type CheckResult = {
  id: string
  name: CheckName
  params: string[]
  total: number
  violations: number
  missing: number
  recordIds: string[]
}

/** true: violation, false: passes, null: a value the check needs is missing */
type Verdict = (row: Row, order: Row | undefined) => boolean | null
type Check = { kinds: readonly ParamKind[]; verdict?: (params: string[]) => Verdict }
type ParamKind = 'cents' | 'days' | 'role' | 'refundColumn' | 'timeColumn' | 'roleColumn' | 'anyColumn' | 'status'

const same = (a: Cell | undefined, b: Cell | undefined): boolean => norm(a) === norm(b)
const norm = (v: Cell | undefined): string => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const cell = (row: Row | undefined, column: string | undefined): Cell => (column === undefined ? null : row?.[column] ?? null)

export const CATALOG = {
  approval_limit: {
    kinds: ['cents', 'role'],
    verdict: ([limit, role]) => (row) => {
      const amount = cell(row, 'amount_cents')
      if (amount === null) return null
      return Number(amount) > Number(limit) && !same(cell(row, 'approved_by_role'), role)
    },
  },
  refund_window: {
    kinds: ['days'],
    verdict: ([days]) => (row, order) => over(calendarDays(cell(order, 'delivered_at'), cell(row, 'requested_at')), days),
  },
  processing_time: {
    kinds: ['days'],
    verdict: ([days]) => (row) => over(calendarDays(cell(row, 'requested_at'), cell(row, 'completed_at')), days),
  },
  required_field: { kinds: ['refundColumn'], verdict: ([column]) => (row) => norm(cell(row, column)) === '' },
  method_match: {
    kinds: [],
    verdict: () => (row, order) => {
      const paid = cell(order, 'payment_method')
      const refunded = cell(row, 'method')
      return paid === null || refunded === null ? null : !same(paid, refunded)
    },
  },
  step_order: {
    kinds: ['timeColumn', 'timeColumn'],
    verdict: ([earlier, later]) => (row) => {
      const a = utcMs(cell(row, earlier))
      const b = utcMs(cell(row, later))
      return a === null || b === null ? null : b < a
    },
  },
  allowed_role: {
    kinds: ['roleColumn', 'role'],
    verdict: ([column, role]) => (row) => {
      const actual = cell(row, column)
      return actual === null ? null : !same(actual, role)
    },
  },
  status_supported: { kinds: ['status'] },
  field_exists: { kinds: ['anyColumn'] },
} as const satisfies Record<string, Check>

function over(actual: number | null, limit: string | undefined): boolean | null {
  return actual === null ? null : actual > Number(limit)
}

const VALID: Record<ParamKind, (value: string) => boolean> = {
  cents: (v) => /^\d{1,9}$/.test(v),
  days: (v) => /^\d{1,4}$/.test(v),
  role: (v) => /^[^,]{1,60}$/.test(v),
  status: (v) => /^[^,]{1,60}$/.test(v),
  refundColumn: (v) => (REFUND_COLUMNS as readonly string[]).includes(v),
  timeColumn: (v) => v.endsWith('_at') && (REFUND_COLUMNS as readonly string[]).includes(v),
  roleColumn: (v) => v.endsWith('_by_role') && (REFUND_COLUMNS as readonly string[]).includes(v),
  anyColumn: (v) => /^[a-z][a-z0-9_]{0,59}$/.test(v),
}

export function isCheckName(name: string): name is CheckName {
  return Object.hasOwn(CATALOG, name)
}

export function paramKinds(name: CheckName): readonly ParamKind[] {
  return CATALOG[name].kinds
}

/** Returns the cleaned parameters, or null if they do not fit the catalog. */
export function cleanParams(name: CheckName, params: readonly string[]): string[] | null {
  const kinds = paramKinds(name)
  if (params.length !== kinds.length) return null
  const clean = params.map((p, i) => {
    const kind = kinds[i]
    const text = p.trim()
    return kind === 'cents' || kind === 'days' ? text.replace(/^0+(?=\d)/, '') : text
  })
  return clean.every((p, i) => { const kind = kinds[i]; return kind !== undefined && VALID[kind](p) }) ? clean : null
}

export const checkId = (name: CheckName, params: readonly string[]): string => `check:${name}:${params.join(',')}`

export function parseCheckId(id: string): { name: CheckName; params: string[] } | null {
  const match = /^check:([a-z_]+)(?::(.*))?$/.exec(id)
  const name = match?.[1] ?? ''
  if (!match || !isCheckName(name)) return null
  const params = cleanParams(name, match[2] ? match[2].split(',') : [])
  return params ? { name, params } : null
}

/** Same ID for the same check, whatever its spacing or letter case. */
export function canonicalId(id: string): string {
  const check = parseCheckId(id)
  return check ? checkId(check.name, check.params.map((p) => norm(p))) : id.trim()
}

export function runCheck(records: Records, name: CheckName, params: readonly string[]): CheckResult {
  const clean = cleanParams(name, params)
  if (!clean) throw new Error(`parameters do not fit ${name}`)
  const result: CheckResult = { id: checkId(name, clean), name, params: clean, total: 0, violations: 0, missing: 0, recordIds: [] }
  if (name === 'status_supported') {
    result.total = records.statuses.length
    result.violations = records.statuses.some((s) => same(s, clean[0])) ? 0 : 1
    return result
  }
  if (name === 'field_exists') {
    result.total = records.refundColumns.length + records.orderColumns.length
    result.violations = [...records.refundColumns, ...records.orderColumns].includes(clean[0] ?? '') ? 0 : 1
    return result
  }
  // A column the export lacks cannot show a violation, so every row counts as missing.
  const needed: readonly string[] = name === 'approval_limit' ? ['amount_cents', 'approved_by_role'] : name === 'required_field' ? clean : []
  if (needed.some((column) => !records.refundColumns.includes(column))) {
    return { ...result, total: records.refunds.length, missing: records.refunds.length }
  }
  const orders = new Map(records.orders.map((o) => [o.id, o]))
  const verdict: Verdict = CATALOG[name].verdict(clean)
  result.total = records.refunds.length
  for (const row of records.refunds) {
    const violated = verdict(row, orders.get(row.order_id ?? null))
    if (violated === null) result.missing += 1
    else if (violated) {
      result.violations += 1
      result.recordIds.push(`refunds:${row.id}`)
    }
  }
  return result
}

/** Checks that describe the system rather than refunds, so they are not a violation in the records. */
const SYSTEM_CHECKS: readonly CheckName[] = ['status_supported', 'field_exists']
export const showsViolation = (check: Pick<CheckResult, 'name' | 'violations'>): boolean => !SYSTEM_CHECKS.includes(check.name) && check.violations > 0

export type ColumnState = 'missing' | 'empty' | 'used'
export function columnState(records: Records, column: string): ColumnState {
  const tables = [
    { columns: records.refundColumns, rows: records.refunds },
    { columns: records.orderColumns, rows: records.orders },
  ].filter((t) => t.columns.includes(column))
  if (tables.length === 0) return 'missing'
  return tables.some((t) => t.rows.some((r) => norm(r[column]) !== '')) ? 'used' : 'empty'
}
