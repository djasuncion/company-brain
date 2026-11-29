import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { currentHashes, DATA_DIRS } from '../shared/hash.ts'
import { loadExpected, loadSources } from '../shared/parse.ts'
import { loadRecords } from '../shared/records.ts'
import { runSchema } from '../shared/run.ts'
import { hasSavedRun, SETS, type SetName } from './status.ts'
import { PASS, scoreRun } from './score.ts'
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
  console.log(`  ${score.pass && untouched ? 'PASS' : 'FAIL'}`)
  return score.pass && untouched
}

for (const set of tuning ? (['dev'] as const) : SETS) {
  try {
    if (!(await scoreSet(set))) process.exitCode = 1
  } catch {
    console.error(`${set}: the saved run or its data cannot be read`)
    process.exitCode = 1
  }
}
