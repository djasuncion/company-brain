import { readdirSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { loadPrompts, runSteps } from '../pipeline/run.ts'
import type { Records } from '../shared/records.ts'
import type { Run } from '../shared/run.ts'
import type { Sources } from '../shared/types.ts'

/** Rebuilds a run from its saved AI replies, without AI, so an edited run.json is noticed. */
export async function matchesCalls(run: Run, calls: string, root: string, sources: Sources, records: Records): Promise<boolean> {
  const ai = { model: run.manifest.model, ask: async (): Promise<never> => { throw new Error('a saved reply is missing') } }
  try {
    const parts = await runSteps({ ai, calls, prompts: loadPrompts(root) }, sources, records)
    const { manifest, ...saved } = run
    return isDeepStrictEqual(JSON.parse(JSON.stringify(parts)), saved) && manifest.calls === readdirSync(calls).filter((f) => f.endsWith('.json')).length
  } catch {
    return false
  }
}
