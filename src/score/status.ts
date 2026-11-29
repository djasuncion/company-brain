import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const SETS = ['dev', 'holdout'] as const
export type SetName = (typeof SETS)[number]

export function hasSavedRun(root: string, set: SetName): boolean {
  return existsSync(join(root, 'runs', set, 'manifest.json'))
}
