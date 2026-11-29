import type { GapType } from '../shared/types.ts'
import type { SavedCheck } from '../shared/run.ts'
import type { Version } from './model.ts'

export const TYPE_LABEL: Record<GapType, string> = {
  sop_vs_people: 'SOP and staff differ',
  sop_vs_records: 'SOP and records differ',
  people_vs_people: 'Staff differ',
  no_sop: 'No procedure',
  no_owner: 'No owner',
  data_not_recorded: 'Not recorded',
  system_unsupported: 'System lacks it',
}

export const VERSION_LABEL: Record<Version['kind'], string> = { sop: 'SOP', staff: 'Staff', records: 'Records' }

const money = (cents: string | undefined): string => `$${(Number(cents) / 100).toFixed(2).replace(/\.00$/, '')}`
const words = (column: string | undefined): string => (column ?? '').replace(/_/g, ' ')

/** What a check counted, in plain words. The numbers come from code. */
export function describeCheck(check: Pick<SavedCheck, 'name' | 'params'>): string {
  const [a, b] = check.params
  switch (check.name) {
    case 'approval_limit': return `were over ${money(a)} and not approved by the ${b}`
    case 'refund_window': return `were requested more than ${a} days after delivery`
    case 'processing_time': return `were completed more than ${a} days after the request`
    case 'required_field': return `have no ${words(a)}`
    case 'method_match': return 'were paid by a different method than the order'
    case 'step_order': return `have "${words(b)}" before "${words(a)}"`
    case 'allowed_role': return `have "${words(a)}" other than the ${b}`
    case 'status_supported': return `there is no status "${a}"`
    case 'field_exists': return `the export has no ${a} column`
  }
}

export const isSystemCheck = (check: Pick<SavedCheck, 'name'>): boolean => check.name === 'status_supported' || check.name === 'field_exists'
