import { z } from 'zod'
import type { Row } from '../shared/records.ts'
import type { Gap, Questions, SavedCheck, Statement } from '../shared/run.ts'
import type { Company, Unit } from '../shared/types.ts'

export const savedScoreSchema = z.object({
  date: z.string(),
  model: z.string(),
  planted: z.int(),
  found: z.int(),
  missed: z.array(z.string()),
  falseAlarms: z.array(z.string()),
  unverified: z.array(z.string()),
  pass: z.boolean(),
})
export type SavedScore = z.infer<typeof savedScoreSchema>

export type Replay = {
  published: boolean
  date: string
  model: string
  company: Company
  speakers: Record<string, string>
  units: Unit[]
  statements: Statement[]
  checks: SavedCheck[]
  gaps: Gap[]
  questions: Questions[]
  rejected: number
  refunds: Row[]
  scores: { dev: SavedScore | null; holdout: SavedScore | null }
}
