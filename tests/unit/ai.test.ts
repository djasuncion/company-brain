import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { z } from 'zod'
import { call, CLAUDE_ARGS, claudeAi, jsonFrom, OutsideError, parseClaudeReply, type Ai } from '../../src/pipeline/ai.ts'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cb-')) })
afterEach(() => rmSync(dir, { recursive: true }))

function fake(...replies: (string | Error)[]): Ai & { asked: number } {
  const ai = {
    model: 'fake-1',
    asked: 0,
    ask: async () => {
      const reply = replies[ai.asked++]
      if (reply === undefined) throw new Error('asked too often')
      if (reply instanceof Error) throw reply
      return { text: reply, model: 'fake-1' }
    },
  }
  return ai
}
const schema = z.object({ n: z.number() })

test('a valid reply is returned and saved', async () => {
  const ai = fake('{"n": 1}')
  expect(await call(ai, dir, 'step', 'x', schema)).toEqual({ ok: true, value: { n: 1 }, attempts: 1 })
  expect(readdirSync(dir)).toHaveLength(1)
})

test('a saved call is never asked again', async () => {
  await call(fake('{"n": 1}'), dir, 'step', 'x', schema)
  const ai = fake()
  expect(await call(ai, dir, 'step', 'x', schema)).toMatchObject({ ok: true, value: { n: 1 } })
  expect(ai.asked).toBe(0)
})

test('different text is a different call', async () => {
  await call(fake('{"n": 1}'), dir, 'step', 'x', schema)
  expect(await call(fake('{"n": 2}'), dir, 'step', 'y', schema)).toMatchObject({ value: { n: 2 } })
})

test('bad output is retried at most twice, then reported', async () => {
  const ai = fake('no', '{"n": "1"}', '[]', '{"n": 1}')
  expect(await call(ai, dir, 'step', 'x', schema)).toMatchObject({ ok: false, attempts: 3 })
  expect(ai.asked).toBe(3)
  const again = fake('{"n": 1}')
  expect(await call(again, dir, 'step', 'x', schema)).toMatchObject({ ok: false })
  expect(again.asked).toBe(0)
})

test('the second retry can succeed', async () => {
  expect(await call(fake('no', '{}', '{"n": 3}'), dir, 'step', 'x', schema)).toEqual({ ok: true, value: { n: 3 }, attempts: 3 })
})

test('an outside failure keeps earlier attempts and can resume', async () => {
  await expect(call(fake('no', new OutsideError('limit')), dir, 'step', 'x', schema)).rejects.toThrow('limit')
  const ai = fake('{"n": 4}')
  expect(await call(ai, dir, 'step', 'x', schema)).toEqual({ ok: true, value: { n: 4 }, attempts: 2 })
  expect(ai.asked).toBe(1)
  const saved = JSON.parse(readFileSync(join(dir, readdirSync(dir)[0]!), 'utf8'))
  expect(saved.attempts.map((a: { problem: string | null }) => a.problem)).toEqual(['not JSON', null])
})

test('an outside failure on the first attempt saves nothing', async () => {
  await expect(call(fake(new OutsideError('limit')), join(dir, 'calls'), 'step', 'x', schema)).rejects.toThrow('limit')
  expect(existsSync(join(dir, 'calls'))).toBe(false)
})

test('only plain or fenced JSON is accepted', () => {
  expect(jsonFrom('```json\n{"n": 1}\n```')).toEqual({ n: 1 })
  expect(() => jsonFrom('Here it is: {"n": 1}')).toThrow()
})

test('replies that are errors, unreadable or from another model are outside failures', () => {
  const reply = { is_error: false, result: 'ok', modelUsage: { 'm-1': {} } }
  expect(parseClaudeReply(JSON.stringify(reply), 'm-1')).toEqual({ text: 'ok', model: 'm-1' })
  expect(() => parseClaudeReply(JSON.stringify({ ...reply, is_error: true }), 'm-1')).toThrow(OutsideError)
  expect(() => parseClaudeReply(JSON.stringify(reply), 'm-2')).toThrow(OutsideError)
  expect(() => parseClaudeReply('limit reached', 'm-1')).toThrow(OutsideError)
})

test('a command that cannot start is an outside failure', async () => {
  await expect(claudeAi('m', join(dir, 'missing')).ask('x')).rejects.toThrow(OutsideError)
})

test('Claude Code runs without tools or customizations', () => {
  expect(CLAUDE_ARGS[CLAUDE_ARGS.indexOf('--tools') + 1]).toBe('')
  expect(CLAUDE_ARGS).toEqual(expect.arrayContaining(['--safe-mode', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']))
})
