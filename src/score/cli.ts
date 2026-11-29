import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { currentHashes, DATA_DIRS } from '../shared/hash.ts'
import { loadExpected, loadSources } from '../shared/parse.ts'
import { loadRecords } from '../shared/records.ts'
import { runSchema } from '../shared/run.ts'
import { hasSavedRun, SETS, type SetName } from './status.ts'
import { PASS, scoreRun } from './score.ts'
import type { SavedScore } from './replay.ts'
import { matchesCalls } from './replay-calls.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')

// --tuning scores the latest local dev run in out/, which is never published.
const tuning = process.argv.includes('--tuning')

async function scoreSet(set: SetName): Promise<boolean> {
  if (!tuning && !hasSavedRun(root, set)) {
    const leftovers = existsSync(join(root, 'runs', set))
    console.log(`${set}: not run${leftovers ? ' (an unfinished run folder exists)' : ''}`)
    return !leftovers
  }
  const dir = join(root, DATA_DIRS[set])
  const folder = join(root, tuning ? 'out' : 'runs', set)
  const run = runSchema.parse(JSON.parse(readFileSync(join(folder, 'run.json'), 'utf8')))
  const score = scoreRun(run, loadExpected(dir), loadSources(dir), loadRecords(dir), currentHashes(root, set))
  const untouched = await matchesCalls(run, join(folder, 'calls'), root, loadSources(dir), loadRecords(dir))
  const list = (items: string[]): string => items.join(', ') || 'none'
  console.log(`${set}: run ${run.manifest.date}, model ${run.manifest.model}, commit ${run.manifest.commit}`)
  console.log(`  found ${score.found.length} of ${score.planted} (pass mark ${PASS.found})`)
  console.log(`  missed: ${list(score.missed)}`)
  console.log(`  false alarms ${score.falseAlarms.length} (at most ${PASS.falseAlarms}): ${list(score.falseAlarms)}`)
  console.log(`  not verified by code: ${list(score.unverified)}`)
  console.log(`  changed since the run: ${list(score.changed)}`)
  console.log(`  rebuilt from its saved AI replies: ${untouched ? 'identical' : 'DIFFERENT'}`)
  const pass = score.pass && untouched
  // The demo shows score.json, so it must be exactly what this command computes.
  const summary: SavedScore = { date: run.manifest.date, model: run.manifest.model, planted: score.planted, found: score.found.length, missed: score.missed, falseAlarms: score.falseAlarms, unverified: score.unverified, pass }
  const file = join(folder, 'score.json')
  if (!tuning && process.argv.includes('--write')) writeFileSync(file, `${JSON.stringify(summary, null, 1)}
`)
  const current = tuning || (existsSync(file) && isDeepStrictEqual(JSON.parse(readFileSync(file, 'utf8')), summary))
  console.log(`  score.json: ${current ? 'matches' : 'missing or different (npm run score -- --write)'}`)
  console.log(`  ${pass && current ? 'PASS' : 'FAIL'}`)
  return pass && current
}

for (const set of tuning ? (['dev'] as const) : SETS) {
  try {
    if (!(await scoreSet(set))) process.exitCode = 1
  } catch {
    console.error(`${set}: the saved run or its data cannot be read`)
    process.exitCode = 1
  }
}
