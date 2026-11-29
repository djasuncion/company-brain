import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { OutsideError, type Ai } from '../../src/pipeline/ai.ts'
import { RefusedError, runPipeline, type Options } from '../../src/pipeline/run.ts'
import { StepError } from '../../src/pipeline/steps.ts'
import { loadExpected, loadSources } from '../../src/shared/parse.ts'
import { loadRecords } from '../../src/shared/records.ts'
import { matchesCalls } from '../../src/score/replay-calls.ts'
import { scoreRun } from '../../src/score/score.ts'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cb-'))
  for (const dir of ['prompts', 'data/dev', 'src/shared', 'src/pipeline']) cpSync(dir, join(root, dir), { recursive: true })
  cpSync('package-lock.json', join(root, 'package-lock.json'))
})
afterEach(() => rmSync(root, { recursive: true }))

const good = {
  statements: [
    { source: 'sop-2:S1', topic: 'approval limit', claim: 'c', quote: 'Refunds over $100 need approval by the Operations manager' },
    { source: 'int-1:L4', topic: 'approval limit', claim: 'c', quote: "We only ask the operations manager when it's above $250." },
    { source: 'int-1:L4', topic: 'approval limit', claim: 'c', quote: 'We never ask anyone.' },
  ],
  checks: {
    checks: [
      { statement: 'st-001', name: 'approval_limit', params: ['10000', 'Operations manager'] },
      { statement: 'st-001', name: 'approval_limit', params: ['5000', 'Operations manager'] },
      { statement: 'st-001', name: 'run_sql', params: ['SELECT 1'] },
    ],
    notCheckable: ['st-002', 'st-999'],
  },
  gaps: [
    { type: 'sop_vs_people', rule: 'approval limit', summary: 's', statements: ['st-001', 'st-002'], checks: [], meta: [], neededStatus: null },
    { type: 'sop_vs_records', rule: 'approval limit', summary: 's', statements: ['st-001'], checks: ['check:approval_limit:10000,Operations manager'], meta: [], neededStatus: null },
    { type: 'sop_vs_people', rule: 'x', summary: 's', statements: ['st-001', 'st-003'], checks: [], meta: [], neededStatus: null },
  ],
  questions: ['Support agent', 'Support lead', 'Operations manager', 'Warehouse associate', 'Finance clerk', 'Janitor'].map((role) => ({ role, questions: ['What do you do?'] })),
}

type Fake = Ai & { seen: string[] }
function fakeAi(change: Record<string, string | Error> = {}): Fake {
  const seen: string[] = []
  return {
    model: 'fake-1',
    seen,
    ask: async (text) => {
      seen.push(text)
      const step = text.startsWith('You are reading') ? 'statements' : text.startsWith('You choose') ? 'checks' : text.startsWith('You compare') ? 'gaps' : 'questions'
      const replies: Record<string, unknown> = { statements: { statements: good.statements }, checks: good.checks, gaps: { gaps: good.gaps }, questions: { questions: good.questions } }
      const reply = change[step]
      if (reply instanceof Error) throw reply
      return { text: reply ?? JSON.stringify(replies[step]), model: 'fake-1' }
    },
  }
}
const options = (ai: Ai, change: Partial<Options> = {}): Options => ({
  root, set: 'dev', publish: false, ai, git: (command) => (command === 'status' ? '' : 'abc123'), claudeCode: 'test', now: () => '2026-01-01T00:00:00Z', ...change,
})

test('a run keeps valid items, logs the rest and passes verification', async () => {
  const run = await runPipeline(options(fakeAi()))
  expect(run.statements.map((s) => s.id)).toEqual(['st-001', 'st-002'])
  expect(run.checks).toMatchObject([{ name: 'approval_limit', violations: 18, statements: ['st-001'] }])
  expect(run.notCheckable).toEqual(['st-002'])
  expect(run.gaps.map((g) => g.type)).toEqual(['sop_vs_people', 'sop_vs_records'])
  expect(run.rejected.map((r) => `${r.step}: ${r.problem}`)).toEqual([
    'statements: quote is not in the source',
    'checks: parameter is not in the quote',
    'checks: not in the catalog',
    'gaps: cites an unknown statement',
    'questions: unknown role',
  ])
  const dir = join(root, 'data/dev')
  const score = scoreRun(run, loadExpected(dir), loadSources(dir), loadRecords(dir), run.manifest.hashes)
  expect(score.found.map((f) => f.expected)).toEqual(['G01', 'G02'])
  expect(score.unverified).toEqual([])
})

test('expected answers are never sent', async () => {
  const ai = fakeAi()
  await runPipeline(options(ai))
  for (const gap of [...loadExpected('data/dev').gaps, ...loadExpected('data/dev').lookAlikes]) {
    for (const text of ai.seen) expect(text).not.toContain(gap.summary)
  }
  expect(ai.seen.join()).not.toContain('lookAlikes')
})

test('the questions step sees the SOPs and roles only', async () => {
  const ai = fakeAi()
  await runPipeline(options(ai))
  const text = ai.seen.find((t) => t.startsWith('A person is going')) ?? ''
  expect(text).toContain('Refunds are completed within 7 days')
  expect(text).not.toContain('int-1')
  expect(text).not.toContain('above $250')
})

test('a run that stops for an outside reason resumes without repeating calls', async () => {
  await expect(runPipeline(options(fakeAi({ gaps: new OutsideError('limit') })))).rejects.toThrow('limit')
  const ai = fakeAi()
  await runPipeline(options(ai))
  expect(ai.seen).toHaveLength(2)
})

test('output that stays invalid ends the run', async () => {
  await expect(runPipeline(options(fakeAi({ gaps: 'no' })))).rejects.toThrow(StepError)
})

test('a published run is written once, from a clean checkout', async () => {
  await expect(runPipeline(options(fakeAi(), { publish: true, git: () => ' M file' }))).rejects.toThrow('clean checkout')
  await runPipeline(options(fakeAi(), { publish: true }))
  expect(existsSync(join(root, 'runs/dev/manifest.json'))).toBe(true)
  expect(existsSync(join(root, 'runs/dev/calls'))).toBe(true)
  await expect(runPipeline(options(fakeAi(), { publish: true }))).rejects.toThrow(RefusedError)
})

test('a published run does not resume under changed prompts', async () => {
  await expect(runPipeline(options(fakeAi({ gaps: new OutsideError('limit') }), { publish: true }))).rejects.toThrow('limit')
  writeFileSync(join(root, 'prompts/gaps.md'), 'You compare differently')
  await expect(runPipeline(options(fakeAi(), { publish: true }))).rejects.toThrow('changed since this run started')
})

test('the holdout runs once, even when its output was invalid', async () => {
  mkdirSync(join(root, 'eval'))
  cpSync('data/dev', join(root, 'eval/holdout'), { recursive: true })
  await expect(runPipeline(options(fakeAi({ gaps: 'no' }), { set: 'holdout' }))).rejects.toThrow(StepError)
  expect(JSON.parse(readFileSync(join(root, 'runs/holdout/failed.json'), 'utf8')).problem).toContain('gaps')
  await expect(runPipeline(options(fakeAi(), { set: 'holdout' }))).rejects.toThrow('runs only once')
})

test('an empty role is logged and does not end the run', async () => {
  const run = await runPipeline(options(fakeAi({ questions: JSON.stringify({ questions: [...good.questions, { role: '', questions: ['x'] }] }) })))
  expect(run.rejected).toContainEqual({ step: 'questions', item: '(empty)', problem: 'unknown role' })
})

test('an edited run no longer matches its saved replies', async () => {
  const run = await runPipeline(options(fakeAi()))
  const dir = join(root, 'data/dev')
  const matches = (r: typeof run) => matchesCalls(r, join(root, 'out/dev/calls'), root, loadSources(dir), loadRecords(dir))
  expect(await matches(run)).toBe(true)
  expect(await matches({ ...run, gaps: run.gaps.slice(1) })).toBe(false)
  expect(await matches({ ...run, rejected: [] })).toBe(false)
  expect(await matches({ ...run, manifest: { ...run.manifest, calls: 9 } })).toBe(false)
  rmSync(join(root, 'out/dev/calls'), { recursive: true })
  expect(await matches(run)).toBe(false)
})
