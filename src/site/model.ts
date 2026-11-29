import type { Gap, SavedCheck, Statement } from '../shared/run.ts'
import type { SopUnit } from '../shared/types.ts'
import type { Replay } from '../score/replay.ts'

export type Rule = { key: string; name: string; gaps: Gap[] }
export type Version = { kind: 'sop' | 'staff' | 'records'; statements: Statement[]; checks: SavedCheck[] }
export type Choice = 'sop' | 'staff' | 'other'
/** Drafts are keyed by SOP section ID, or NEW_SECTION when no procedure covers the rule. */
export type Draft = { choice: Choice; text: string; drafts: Record<string, string> }
export type Approved = Draft & { date: string }
/** A pending decision never changes the SOP. An earlier approval stays until the new draft is approved. */
export type Decision = { pending: Draft | null; approved: Approved | null }
export type Decisions = Record<string, Decision>
export const NEW_SECTION = 'new'

const squeeze = (text: string): string => text.replace(/\s+/g, ' ').trim()
export const ruleKey = (gap: Pick<Gap, 'rule'>): string => squeeze(gap.rule).toLowerCase().replace(/[^a-z0-9]+/g, '-')

export function rulesOf(gaps: readonly Gap[]): Rule[] {
  const rules = new Map<string, Rule>()
  for (const gap of gaps) {
    const key = ruleKey(gap)
    const rule = rules.get(key) ?? { key, name: gap.rule, gaps: [] }
    rule.gaps.push(gap)
    rules.set(key, rule)
  }
  return [...rules.values()]
}

/** Everything a rule's gaps cite, split by who is speaking. Never empty for a validated gap. */
export function versionsOf(rule: Rule, replay: Pick<Replay, 'statements' | 'checks'>): Version[] {
  const ids = new Set(rule.gaps.flatMap((g) => g.statements))
  const checkIds = new Set(rule.gaps.flatMap((g) => g.checks).map(canonical))
  const cited = replay.statements.filter((s) => ids.has(s.id))
  const versions: Version[] = [
    { kind: 'sop', statements: cited.filter((s) => s.source.startsWith('sop-')), checks: [] },
    { kind: 'staff', statements: cited.filter((s) => s.source.startsWith('int-')), checks: [] },
    { kind: 'records', statements: [], checks: replay.checks.filter((c) => checkIds.has(canonical(c.id)) && c.violations > 0) },
  ]
  return versions.filter((v) => v.statements.length + v.checks.length > 0)
}

/** Same form as the pipeline gives check IDs, without loading its record code in the browser. */
export const canonical = (id: string): string => {
  const [head, name, ...rest] = id.split(':')
  return head === 'check' ? `check:${name}:${rest.join(':').split(',').map((p) => squeeze(p).toLowerCase()).join(',')}` : id
}

export type Target = { section: SopUnit; quotes: string[] }

/** Every SOP section a rule cites. The first is the one a record or staff gap disputes. */
export function targetsOf(rule: Rule, replay: Pick<Replay, 'statements' | 'checks' | 'units'>): Target[] {
  const statements = versionsOf(rule, replay).find((v) => v.kind === 'sop')?.statements ?? []
  const disputed = ['sop_vs_records', 'sop_vs_people'].flatMap((type) => rule.gaps.filter((g) => g.type === type).flatMap((g) => g.statements))
  const rank = (id: string): number => {
    const at = disputed.indexOf(id)
    return at < 0 ? disputed.length : at
  }
  const targets = new Map<string, Target>()
  for (const statement of [...statements].sort((a, b) => rank(a.id) - rank(b.id))) {
    const section = replay.units.find((u): u is SopUnit => u.kind === 'sop' && u.id === statement.source)
    if (!section) continue
    const target = targets.get(section.id) ?? { section, quotes: [] }
    target.quotes.push(statement.quote)
    targets.set(section.id, target)
  }
  return [...targets.values()]
}

/**
 * A plain template: the chosen text replaces the disputed quote in the first section. Other cited
 * sections start unchanged, and a visitor edits any of them before approving.
 */
export function draftsFor(rule: Rule, replay: Pick<Replay, 'statements' | 'checks' | 'units'>, choice: Choice, text: string): Record<string, string> {
  const targets = targetsOf(rule, replay)
  const chosen = text.trim()
  if (targets.length === 0) return { [NEW_SECTION]: `${rule.name}: ${chosen}` }
  return Object.fromEntries(targets.map(({ section, quotes }, i) => {
    if (choice === 'sop' || i > 0) return [section.id, section.text]
    const flat = squeeze(section.text)
    const quote = squeeze(quotes[0] ?? '')
    return [section.id, flat.includes(quote) ? flat.replace(quote, () => chosen) : `${flat} ${chosen}`]
  }))
}

export function decide(decision: Decision | undefined, draft: Draft): Decision {
  return { pending: draft, approved: decision?.approved ?? null }
}

export function approve(decision: Decision, date: string): Decision {
  const pending = decision.pending
  if (!pending || Object.values(pending.drafts).some((d) => !d.trim())) return decision
  const drafts = Object.fromEntries(Object.entries(pending.drafts).map(([id, d]) => [id, d.trim()]))
  return { pending: null, approved: { ...pending, drafts, date } }
}

export function searchAnswers(decisions: Decisions, rules: Rule[], query: string): { rule: Rule; approved: Approved }[] {
  const words = squeeze(query).toLowerCase().split(' ').filter(Boolean)
  return rules.flatMap((rule) => {
    const approved = decisions[rule.key]?.approved
    if (!approved) return []
    const text = `${rule.name} ${Object.values(approved.drafts).join(' ')}`.toLowerCase()
    return words.every((w) => text.includes(w)) ? [{ rule, approved }] : []
  })
}

const KEY = 'company-brain-decisions'
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export function loadDecisions(storage: () => Storage): Decisions {
  try {
    const value: unknown = JSON.parse(storage().getItem(KEY) ?? '{}')
    return Object.fromEntries(Object.entries(value ?? {}).filter(([, d]) => isDecision(d)))
  } catch {
    return {}
  }
}

/** Returns false when the browser does not allow storage. The page keeps working without it. */
export function saveDecisions(storage: () => Storage, decisions: Decisions): boolean {
  try {
    if (Object.keys(decisions).length) storage().setItem(KEY, JSON.stringify(decisions))
    else storage().removeItem(KEY)
    return true
  } catch {
    return false
  }
}

function isDraft(value: unknown): value is Draft {
  const d = value as Partial<Draft> | null
  if (typeof d !== 'object' || d === null || typeof d.text !== 'string' || !['sop', 'staff', 'other'].includes(d.choice ?? '')) return false
  if (typeof d.drafts !== 'object' || d.drafts === null) return false
  const drafts = Object.values(d.drafts)
  return drafts.length > 0 && drafts.every((v) => typeof v === 'string')
}

function isDecision(value: unknown): value is Decision {
  const d = value as Partial<Decision> | null
  if (typeof d !== 'object' || d === null) return false
  const approved = d.approved
  return (d.pending === null || isDraft(d.pending)) && (approved === null || (isDraft(approved) && typeof approved.date === 'string'))
}
