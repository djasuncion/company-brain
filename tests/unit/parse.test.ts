import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { loadExpected, loadSources, parseInterview, parseSop } from '../../src/shared/parse.ts'
import { loadRecords } from '../../src/shared/records.ts'
import type { Expected } from '../../src/shared/types.ts'
import { expectedProblems } from '../../src/shared/validate.ts'

describe('parseSop', () => {
  test('splits sections and keeps their text', () => {
    const units = parseSop('sop-1', '# Title\nintro\n## S1 Scope\nOne.\n\nTwo.\r\n## S2: Limits\nThree.\n')
    expect(units).toEqual([
      { kind: 'sop', id: 'sop-1:S1', doc: 'sop-1', title: 'Scope', text: 'One.\n\nTwo.' },
      { kind: 'sop', id: 'sop-1:S2', doc: 'sop-1', title: 'Limits', text: 'Three.' },
    ])
  })
  test.each([
    ['duplicate section', '## S1\na\n## S1\nb'],
    ['empty section', '## S1\n\n## S2\nb'],
    ['no sections', 'just text'],
    ['without a section ID', '## S1\na\n## Notes\nb'],
    ['without a section ID', '## S1\na\n##S2 B\nb'],
    ['without a section ID', '## S1\na\n ## S2 B\nb'],
    ['without a section ID', '## S1.5 A\na'],
  ])('rejects: %s', (message, text) => {
    expect(() => parseSop('sop-1', text)).toThrow(message)
  })
})

describe('parseInterview', () => {
  test('reads the role, both sides and wrapped lines', () => {
    const { speaker, units } = parseInterview('int-2', '# Role: Support agent B\n\nL1 Q: Who?\nL2 A: Me,\n  mostly.\n')
    expect(speaker).toBe('Support agent B')
    expect(units.map((u) => [u.id, u.who, u.text])).toEqual([
      ['int-2:L1', 'Q', 'Who?'],
      ['int-2:L2', 'A', 'Me,\nmostly.'],
    ])
  })
  test.each([
    ['no role', 'L1 A: hi'],
    ['duplicate line', 'Agent A\nL1 A: a\nL1 A: b'],
    ['no answers', 'Agent A\nL1 Q: a'],
    ['empty line', 'Agent A\nL1 Q:\nL2 A: b'],
    ['malformed', 'Agent A\nL1 A: b\nL2 a: c'],
    ['malformed', 'Agent A\nL1 A: b\n**L2 A:** c'],
  ])('rejects: %s', (message, text) => {
    expect(() => parseInterview('int-1', text)).toThrow(message)
  })
})

describe('files', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cb-'))
    mkdirSync(join(dir, 'sops'))
    mkdirSync(join(dir, 'interviews'))
    for (const n of [1, 2, 3]) writeFileSync(join(dir, `sops/sop-${n}.md`), '## S1\ntext')
    for (const n of [1, 2, 3, 4, 5]) writeFileSync(join(dir, `interviews/int-${n}.md`), `Agent ${n}\nL1 A: yes`)
    writeFileSync(join(dir, 'company.json'), JSON.stringify({ name: 'X', demo: true, roles: ['Agent'], steps: [{ id: 'approval', ownerRole: null }] }))
  })
  afterEach(() => rmSync(dir, { recursive: true }))

  test('loads every unit', () => {
    const sources = loadSources(dir)
    expect(sources.units).toHaveLength(8)
    expect(sources.speakers['int-5']).toBe('Agent 5')
  })
  test('a missing file is named', () => {
    rmSync(join(dir, 'interviews/int-4.md'))
    expect(() => loadSources(dir)).toThrow('interviews/int-4.md')
  })
  test('a company that is not marked as demo is refused', () => {
    writeFileSync(join(dir, 'company.json'), JSON.stringify({ name: 'SECRET', demo: false, roles: ['a'], steps: [{ id: 'a', ownerRole: null }] }))
    expect(() => loadSources(dir)).toThrow('demo')
  })
  test('errors never quote the file', () => {
    writeFileSync(join(dir, 'expected.json'), '{"SECRET": ')
    expect(() => loadExpected(dir)).toThrow(/^((?!SECRET).)*$/)
    writeFileSync(join(dir, 'expected.json'), JSON.stringify({ gaps: [{ id: 'G1', type: 'SECRET', summary: 's', evidence: [['x']] }], lookAlikes: [] }))
    expect(() => loadExpected(dir)).toThrow(/^((?!SECRET).)*$/)
  })
})

describe('expectedProblems', () => {
  const sources = loadSources('data/dev')
  const records = loadRecords('data/dev')
  const good = (): Expected => loadExpected('data/dev')
  const problems = (change: (e: Expected) => void): string[] => {
    const e = good()
    change(e)
    return expectedProblems(e, sources, records)
  }
  const set = (id: string, evidence: string[][]) => (e: Expected): void => { e.gaps.find((g) => g.id === id)!.evidence = evidence }
  test('accepts a complete set', () => expect(problems(() => undefined)).toEqual([]))
  test('counts gaps and look-alikes', () => {
    expect(problems((e) => { e.gaps.splice(0, 1); e.lookAlikes.pop() })).toEqual(['expected.json: 14 gaps, not 15', 'expected.json: 7 look-alikes, not 8'])
  })
  test('requires every type', () => {
    expect(problems((e) => { e.gaps = e.gaps.filter((g) => g.type !== 'no_owner') })).toContain('expected.json: no gap of type no_owner')
  })
  test('finds duplicate and unknown IDs', () => {
    const found = problems((e) => { e.lookAlikes[0]!.id = 'G01'; e.lookAlikes[1]!.evidence = [['sop-9:S1']] })
    expect(found).toEqual(['expected.json: duplicate ID', 'expected.json: lookAlikes.1.evidence.0.0 is not a known ID'])
    expect(problems(set('G02', [['sop-2:S1'], ['refunds:R-9999']]))).toContain('expected.json: gaps.1.evidence.1.0 is not a known ID')
    expect(problems(set('G10', [['sop-3:S1'], ['meta:owner:nothing']]))).toContain('expected.json: gaps.9.evidence.1.0 is not a known ID')
  })
  test.each([
    ['G01', [['sop-2:S1']], 'does not fit'],
    ['G11', [['sop-2:S1']], 'does not fit'],
    ['G03', [['int-1:L4'], ['int-1:L6']], 'one interview'],
    ['G10', [['sop-3:S1'], ['meta:owner:payment']], 'has an owner'],
    ['G13', [['sop-1:S4'], ['meta:column:reason']], 'is recorded'],
    ['G02', [['sop-2:S1'], ['refunds:R-0001']], 'no record check'],
    ['G02', [['sop-2:S1'], ['check:status_supported:zzz']], 'no record check'],
    ['G02', [['sop-2:S1'], ['check:required_field:reason', 'check:method_match']], 'no violations'],
  ] as [string, string[][], string][])('%s with %j is refused', (id, evidence, problem) => {
    expect(problems(set(id, evidence)).join()).toContain(problem)
  })
  test('checks the number of refunds and the speakers', () => {
    const few = { ...records, refunds: records.refunds.slice(0, 149) }
    const many = { ...records, refunds: Array.from({ length: 301 }, (_, i) => ({ ...records.refunds[0]!, id: `R-${i}` })) }
    expect(expectedProblems(good(), sources, few).join()).toContain('149 refunds')
    expect(expectedProblems(good(), sources, many).join()).toContain('301 refunds')
    expect(expectedProblems(good(), { ...sources, speakers: { 'int-1': 'Jane Roe' } }, records)).toContain('int-1: the speaker is not a listed role')
  })
})
