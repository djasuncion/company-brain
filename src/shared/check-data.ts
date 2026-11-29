import { DataError, loadExpected, loadSources } from './parse.ts'
import { expectedProblems } from './validate.ts'

const DIRS: Record<string, string> = { dev: 'data/dev', holdout: 'eval/holdout' }
const at = process.argv.indexOf('--set')
const dir = DIRS[process.argv[at + 1] ?? '']

if (at < 0 || !dir) {
  console.error('usage: npm run check-data -- --set dev|holdout')
  process.exitCode = 1
} else {
  try {
    const sources = loadSources(dir)
    const expected = loadExpected(dir)
    const problems = expectedProblems(expected, sources)
    console.log(`units: ${sources.units.length}, gaps: ${expected.gaps.length}, look-alikes: ${expected.lookAlikes.length}`)
    for (const problem of problems) console.log(problem)
    console.log(problems.length ? `${problems.length} problems` : 'ok')
    if (problems.length) process.exitCode = 1
  } catch (error) {
    console.error(error instanceof DataError ? error.message : 'unexpected error while reading the data')
    process.exitCode = 1
  }
}
