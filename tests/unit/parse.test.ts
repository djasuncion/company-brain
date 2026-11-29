import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { loadExpected, loadSources, parseInterview, parseSop } from '../../src/shared/parse.ts'
import { GAP_TYPES, type Expected, type Sources } from '../../src/shared/types.ts'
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
  const sources: Sources = {
    company: { name: 'X', demo: true, roles: ['a'], steps: [{ id: 'approval', ownerRole: null }] },
    units: [{ kind: 'sop', id: 'sop-1:S1', doc: 'sop-1', title: '', text: 't' }],
    speakers: {},
  }
  const good = (): Expected => ({
    gaps: Array.from({ length: 15 }, (_, i) => ({ id: `G${i}`, type: GAP_TYPES[i % 7]!, summary: 's', evidence: [['sop-1:S1'], ['meta:owner:approval', 'check:method_match:']] })),
    lookAlikes: Array.from({ length: 8 }, (_, i) => ({ id: `N${i}`, summary: 's', evidence: [['sop-1:S1']] })),
  })
  test('accepts a complete set', () => expect(expectedProblems(good(), sources)).toEqual([]))
  test('counts gaps', () => {
    const e = good()
    e.gaps.pop()
    expect(expectedProblems(e, sources)).toEqual(['expected.json: 14 gaps, not 15'])
  })
  test('requires every type', () => {
    const e = good()
    for (const gap of e.gaps) if (gap.type === 'no_sop') gap.type = 'no_owner'
    expect(expectedProblems(e, sources)).toEqual(['expected.json: no gap of type no_sop'])
  })
  test('finds duplicate and unknown IDs', () => {
    const e = good()
    e.lookAlikes[0]!.id = 'G0'
    e.gaps[2]!.evidence[0] = ['sop-9:S1']
    expect(expectedProblems(e, sources)).toEqual(['expected.json: duplicate ID', 'expected.json: gaps.2.evidence.0.0 is not a known ID'])
  })
})
