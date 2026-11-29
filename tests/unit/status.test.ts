import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { hasSavedRun } from '../../src/score/status.ts'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'cb-')) })
afterEach(() => { rmSync(root, { recursive: true }) })

test('a set without a manifest has not been run', () => {
  mkdirSync(join(root, 'runs', 'dev'), { recursive: true })
  expect(hasSavedRun(root, 'dev')).toBe(false)
})

test('a manifest counts only for its own set', () => {
  mkdirSync(join(root, 'runs', 'dev'), { recursive: true })
  writeFileSync(join(root, 'runs', 'dev', 'manifest.json'), '{}')
  expect(hasSavedRun(root, 'dev')).toBe(true)
  expect(hasSavedRun(root, 'holdout')).toBe(false)
})
