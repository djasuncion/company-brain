import { DataError, loadExpected, loadSources } from './parse.ts'
import { loadRecords } from './records.ts'
import { expectedProblems } from './validate.ts'

const DIRS: Record<string, string> = { dev: 'data/dev', holdout: 'eval/holdout' }
const at = process.argv.indexOf('--set')
const set = process.argv[at + 1] ?? ''
const dir = Object.hasOwn(DIRS, set) ? DIRS[set] : undefined

if (at < 0 || !dir) {
  console.error('usage: npm run check-data -- --set dev|holdout')
  process.exitCode = 1
} else {
  try {
    const sources = loadSources(dir)
    const expected = loadExpected(dir)
    const records = loadRecords(dir)
    const problems = expectedProblems(expected, sources, records)
    console.log(`units: ${sources.units.length}, gaps: ${expected.gaps.length}, look-alikes: ${expected.lookAlikes.length}, refunds: ${records.refunds.length}`)
    for (const problem of problems) console.log(problem)
    console.log(problems.length ? `${problems.length} problems` : 'ok')
    if (problems.length) process.exitCode = 1
  } catch (error) {
    console.error(error instanceof DataError ? error.message : 'unexpected error while reading the data')
    process.exitCode = 1
  }
}
