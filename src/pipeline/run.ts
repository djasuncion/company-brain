import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { currentHashes, DATA_DIRS } from '../shared/hash.ts'
import { loadSources } from '../shared/parse.ts'
import { loadRecords, type Records } from '../shared/records.ts'
import type { Sources } from '../shared/types.ts'
import { runSchema, type Run } from '../shared/run.ts'
import { OutsideError, type Ai } from './ai.ts'
import { chooseChecks, extractStatements, proposeGaps, StepError, suggestQuestions, type Context, type Prompts } from './steps.ts'

export type Options = { root: string; set: 'dev' | 'holdout'; publish: boolean; ai: Ai; git: (...args: string[]) => string; claudeCode: string; now: () => string }

export class RefusedError extends Error {}

export type RunParts = Omit<Run, 'manifest'>

/** Plain code around four saved calls, so the scorer can repeat it without AI. */
export async function runSteps(ctx: Context, sources: Sources, records: Records): Promise<RunParts> {
  const st = await extractStatements(ctx, sources)
  const ch = await chooseChecks(ctx, sources, records, st.statements)
  const gp = await proposeGaps(ctx, sources, records, st.statements, ch.checks)
  const qu = await suggestQuestions(ctx, sources)
  return {
    statements: st.statements,
    notCheckable: ch.notCheckable,
    checks: ch.checks,
    gaps: gp.gaps,
    questions: qu.questions,
    rejected: [...st.rejected, ...ch.rejected, ...gp.rejected, ...qu.rejected].map((r) => ({ ...r, item: r.item.trim() || '(empty)' })),
  }
}

export function loadPrompts(root: string): Prompts {
  const read = (name: string): string => readFileSync(join(root, 'prompts', `${name}.md`), 'utf8').replace(/\r\n/g, '\n').trim()
  return { statements: read('statements'), checks: read('checks'), gaps: read('gaps'), questions: read('questions') }
}

/** Everything the run needs to know about its folder, or a refusal. */
function prepare(o: Options): { out: string; final: string | null } {
  const publish = o.publish || o.set === 'holdout'
  const final = publish ? join(o.root, 'runs', o.set) : null
  // A holdout run is single: once a run folder exists, nothing may start again, whatever it holds.
  if (final && o.set === 'holdout' && existsSync(final) && readdirSync(final).length > 0) throw new RefusedError('a saved holdout run exists, and it runs only once')
  if (final && existsSync(join(final, 'run.json'))) throw new RefusedError(`runs/${o.set} already holds a published run`)
  if (publish && o.git('status', '--porcelain') !== '') throw new RefusedError('a published run needs a clean checkout')
  return { out: join(o.root, 'out', publish ? `${o.set}-publish` : o.set), final }
}

export async function runPipeline(o: Options): Promise<Run> {
  const { out, final } = prepare(o)
  const dir = join(o.root, DATA_DIRS[o.set])
  const hashes = currentHashes(o.root, o.set)
  const sources = loadSources(dir)
  const records = loadRecords(dir)
  const calls = join(out, 'calls')
  // A published run must resume under the same code and inputs it started with.
  const marker = join(out, 'started.json')
  if (final) {
    const started = JSON.stringify({ model: o.ai.model, hashes })
    mkdirSync(out, { recursive: true })
    if (!existsSync(marker)) writeFileSync(marker, started)
    else if (readFileSync(marker, 'utf8') !== started) throw new RefusedError('the code, prompts or inputs changed since this run started')
  }
  const ctx = { ai: o.ai, calls, prompts: loadPrompts(o.root) }

  let run: Run
  try {
    const parts = await runSteps(ctx, sources, records)
    run = runSchema.parse({
      manifest: { set: o.set, date: o.now(), commit: o.git('rev-parse', 'HEAD'), model: o.ai.model, claudeCode: o.claudeCode, calls: readdirSync(calls).filter((f) => f.endsWith('.json')).length, hashes },
      ...parts,
    } satisfies Run)
  } catch (error) {
    // Anything but an outside failure is a result: the holdout attempt is used up, and it is saved as failed.
    if (final && o.set === 'holdout' && !(error instanceof OutsideError)) {
      mkdirSync(final, { recursive: true })
      if (existsSync(calls)) renameSync(calls, join(final, 'calls'))
      const problem = error instanceof StepError ? error.message : error instanceof Error ? error.name : 'unknown error'
      writeFileSync(join(final, 'failed.json'), `${JSON.stringify({ date: o.now(), problem, model: o.ai.model, hashes }, null, 1)}
`)
    }
    throw error
  }

  const target = final ?? out
  mkdirSync(target, { recursive: true })
  if (final) renameSync(calls, join(final, 'calls'))
  writeFileSync(join(target, 'run.json'), `${JSON.stringify(run, null, 1)}\n`)
  writeFileSync(join(target, 'manifest.json'), `${JSON.stringify(run.manifest, null, 1)}\n`)
  return run
}
