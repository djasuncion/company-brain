import { describe, expect, test } from 'vitest'
import { approve, decide, draftsFor, loadDecisions, rulesOf, saveDecisions, searchAnswers, targetsOf, versionsOf, type Decision, type Draft } from '../../src/site/model.ts'
import type { Gap } from '../../src/shared/run.ts'
import type { Unit } from '../../src/shared/types.ts'

const gap = (id: string, rule: string, statements: string[], checks: string[] = []): Gap => ({ id, type: 'sop_vs_people', rule, summary: 's', statements, checks, meta: [], neededStatus: null, evidence: [] })
const unit: Unit = { kind: 'sop', id: 'sop-1:S1', doc: 'sop-1', title: 'Limit', text: 'Over $100\nneeds a manager. Be kind.' }
const replay = {
  units: [unit],
  statements: [
    { id: 'a', source: 'sop-1:S1', topic: 't', claim: 'c', quote: 'Over $100 needs a manager.' },
    { id: 'b', source: 'int-1:L2', topic: 't', claim: 'c', quote: 'Only above $250.' },
  ],
  checks: [{ id: 'check:approval_limit:10000,Manager', name: 'approval_limit' as const, params: ['10000', 'Manager'], total: 9, violations: 3, missing: 0, recordIds: [], statements: ['a'] }],
}
const rules = rulesOf([gap('1', 'Approval limit', ['a', 'b']), gap('2', 'approval  limit', ['a'], ['check:approval_limit:10000,manager']), gap('3', 'Other', ['b'])])
const rule = rules[0]!
const draft: Draft = { choice: 'staff', text: 't', drafts: { 'sop-1:S1': 'Only above $250.' } }
const decision = (change: Partial<Decision> = {}): Decision => ({ pending: draft, approved: null, ...change })

test('gaps about one rule are grouped, with a version per side', () => {
  expect(rules.map((r) => r.gaps.length)).toEqual([2, 1])
  expect(versionsOf(rule, replay).map((v) => v.kind)).toEqual(['sop', 'staff', 'records'])
  expect(versionsOf(rules[1]!, replay).map((v) => v.kind)).toEqual(['staff'])
})

describe('drafts', () => {
  const of = (text: string) => draftsFor(rule, replay, 'staff', text)
  test('replace the quote in its section', () => expect(of('Only above $250.')).toEqual({ 'sop-1:S1': 'Only above $250. Be kind.' }))
  test('keep special replacement characters', () => expect(of('$& and $1')).toEqual({ 'sop-1:S1': '$& and $1 Be kind.' }))
  test('keep the SOP as it is when the SOP is chosen', () => expect(draftsFor(rule, replay, 'sop', 'x')).toEqual({ 'sop-1:S1': unit.text }))
  test('start a new section when no SOP covers the rule', () => {
    expect(targetsOf(rules[1]!, replay)).toEqual([])
    expect(draftsFor(rules[1]!, replay, 'other', 'x')).toEqual({ new: 'Other: x' })
  })
  test('show every cited section, and change the disputed one first', () => {
    const two = {
      ...replay,
      units: [unit, { ...unit, id: 'sop-1:S2', text: 'Small ones need a lead.' }],
      statements: [...replay.statements, { id: 'z', source: 'sop-1:S2', topic: 't', claim: 'c', quote: 'Small ones need a lead.' }],
    }
    const disputed = rulesOf([gap('1', 'R', ['z', 'b']), { ...gap('2', 'R', ['a']), type: 'sop_vs_records' }])[0]!
    expect(targetsOf(disputed, two).map((t) => t.section.id)).toEqual(['sop-1:S1', 'sop-1:S2'])
    expect(draftsFor(disputed, two, 'other', 'New.')).toEqual({ 'sop-1:S1': 'New. Be kind.', 'sop-1:S2': 'Small ones need a lead.' })
  })
})

describe('deciding and approving', () => {
  const first = approve(decision(), '2026-01-01T00:00:00Z')
  test('approval takes the pending draft', () => {
    expect(first).toEqual({ pending: null, approved: { ...draft, date: '2026-01-01T00:00:00Z' } })
  })
  test('a new decision leaves the earlier approval live', () => {
    const again = decide(first, { ...draft, drafts: { 'sop-1:S1': 'Different.' } })
    expect(again.approved).toEqual(first.approved)
    expect(searchAnswers({ [rule.key]: again }, rules, 'different')).toEqual([])
    expect(searchAnswers({ [rule.key]: again }, rules, '$250')).toHaveLength(1)
  })
  test('an empty draft or no draft cannot be approved', () => {
    const empty = decision({ pending: { ...draft, drafts: { a: '  ' } } })
    expect(approve(empty, 'd')).toBe(empty)
    expect(approve(first, 'd')).toBe(first)
  })
})

test('search finds approved answers only, by every word', () => {
  expect(searchAnswers({ [rule.key]: decision() }, rules, 'limit')).toEqual([])
  const approved = { [rule.key]: approve(decision(), 'd') }
  expect(searchAnswers(approved, rules, 'LIMIT $250')).toHaveLength(1)
  expect(searchAnswers(approved, rules, 'limit chargeback')).toEqual([])
})

describe('storage', () => {
  const blocked = (): Storage => { throw new Error('denied') }
  const memory = (): { storage: () => Storage; data: Map<string, string> } => {
    const data = new Map<string, string>()
    return { data, storage: () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }) as unknown as Storage }
  }
  test('blocked storage is not an error', () => {
    expect(loadDecisions(blocked)).toEqual({})
    expect(saveDecisions(blocked, { x: decision() })).toBe(false)
  })
  test('decisions are saved, read back and removed', () => {
    const { storage, data } = memory()
    expect(saveDecisions(storage, { x: decision() })).toBe(true)
    expect(loadDecisions(storage)).toEqual({ x: decision() })
    saveDecisions(storage, {})
    expect(data.size).toBe(0)
  })
  test('damaged saved data is ignored', () => {
    const { storage, data } = memory()
    for (const bad of ['{', 'null', '[1]', '{"x":{"choice":"maybe"}}', '{"x":null}', '{"x":{"pending":null,"approved":{"choice":"sop","text":"t","drafts":{"a":"b"},"date":5}}}', '{"x":{"pending":{"choice":"sop","text":"t","drafts":{}},"approved":null}}']) {
      data.set('company-brain-decisions', bad)
      expect(loadDecisions(storage)).toEqual({})
    }
  })
})
