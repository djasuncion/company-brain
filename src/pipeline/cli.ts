import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DataError } from '../shared/parse.ts'
import { claudeAi, claudeCommand, MODEL, OutsideError } from './ai.ts'
import { RefusedError, runPipeline } from './run.ts'
import { StepError } from './steps.ts'

async function main(): Promise<void> {
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
  const at = process.argv.indexOf('--set')
  const set = process.argv[at + 1]
  if (at < 0 || (set !== 'dev' && set !== 'holdout')) throw new RefusedError('usage: npm run pipeline -- --set dev|holdout [--publish]')
  const command = claudeCommand()
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const claudeCode = execFileSync(command, ['--version'], { encoding: 'utf8' }).trim()
  const run = await runPipeline({ root, set, publish: process.argv.includes('--publish'), ai: claudeAi(MODEL, command), git, claudeCode, now: () => new Date().toISOString() })
  console.log(`${set}: ${run.statements.length} statements, ${run.checks.length} checks, ${run.gaps.length} gaps, ${run.rejected.length} rejected, ${run.manifest.calls} saved calls`)
  if (set === 'dev') for (const r of run.rejected) console.log(`  rejected ${r.step}: ${r.item}: ${r.problem}`)
}

main().catch((error: unknown) => {
  // Other errors could carry file contents, and the holdout must not be printed.
  const known = error instanceof OutsideError || error instanceof StepError || error instanceof RefusedError || error instanceof DataError
  console.error(known ? error.message : `failed: ${error instanceof Error ? error.name : 'unknown error'}`)
  process.exitCode = 1
})
