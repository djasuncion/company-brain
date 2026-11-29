import { z } from 'zod'
import { CATALOG, isCheckName, type CheckName } from './records.ts'
import { gapTypeSchema } from './types.ts'

const text = z.string().min(1)
const checkName = z.enum(Object.keys(CATALOG).filter(isCheckName) as [CheckName, ...CheckName[]])

export const statementSchema = z.object({ id: text, source: text, topic: text, claim: text, quote: text })
export const checkResultSchema = z.object({
  id: text,
  name: checkName,
  params: z.array(z.string()),
  total: z.int().min(0),
  violations: z.int().min(0),
  missing: z.int().min(0),
  recordIds: z.array(text),
  statements: z.array(text),
})
export const gapSchema = z.object({
  id: text,
  type: gapTypeSchema,
  rule: text,
  summary: text,
  statements: z.array(text),
  checks: z.array(text),
  meta: z.array(text),
  neededStatus: z.string().nullable(),
  evidence: z.array(text),
})
export const rejectionSchema = z.object({ step: text, item: text, problem: text })
export const questionSchema = z.object({ role: text, questions: z.array(text).min(1) })
export const manifestSchema = z.object({
  set: z.enum(['dev', 'holdout']),
  date: text,
  commit: text,
  model: text,
  claudeCode: text,
  calls: z.int().min(0),
  hashes: z.object({ prompts: text, pipeline: text, inputs: text }),
})
export const runSchema = z.object({
  manifest: manifestSchema,
  statements: z.array(statementSchema),
  notCheckable: z.array(text),
  checks: z.array(checkResultSchema),
  gaps: z.array(gapSchema),
  questions: z.array(questionSchema),
  rejected: z.array(rejectionSchema),
})

export type Statement = z.infer<typeof statementSchema>
export type SavedCheck = z.infer<typeof checkResultSchema>
export type Gap = z.infer<typeof gapSchema>
export type Rejection = z.infer<typeof rejectionSchema>
export type Questions = z.infer<typeof questionSchema>
export type Manifest = z.infer<typeof manifestSchema>
export type Run = z.infer<typeof runSchema>
