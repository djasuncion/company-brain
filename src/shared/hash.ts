import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const FROZEN_PIPELINE = ['src/pipeline', 'src/shared', 'package-lock.json']
export const DATA_DIRS = { dev: 'data/dev', holdout: 'eval/holdout' } as const

function filesIn(root: string, path: string): string[] {
  const full = join(root, path)
  if (statSync(full).isFile()) return [path]
  return readdirSync(full).filter((name) => name !== '.gitkeep').flatMap((name) => filesIn(root, `${path}/${name}`))
}

/** Same on Windows and Linux: sorted forward-slash paths, and line endings do not count. */
export function hashPaths(root: string, paths: readonly string[]): string {
  const hash = createHash('sha256')
  for (const file of paths.flatMap((p) => filesIn(root, p)).sort()) {
    const content = readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n')
    hash.update(`${file}\n${content.length}\n${content}`)
  }
  return hash.digest('hex')
}

export function currentHashes(root: string, set: keyof typeof DATA_DIRS): { prompts: string; pipeline: string; inputs: string } {
  return {
    prompts: hashPaths(root, ['prompts']),
    pipeline: hashPaths(root, FROZEN_PIPELINE),
    // The expected answers are included, so editing them after a run is noticed. They never reach a prompt.
    inputs: hashPaths(root, [DATA_DIRS[set]]),
  }
}
