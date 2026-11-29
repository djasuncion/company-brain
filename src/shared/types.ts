import { z } from 'zod'

export const GAP_TYPES = [
  'sop_vs_people',
  'sop_vs_records',
  'people_vs_people',
  'no_sop',
  'no_owner',
  'data_not_recorded',
  'system_unsupported',
] as const
export const gapTypeSchema = z.enum(GAP_TYPES)
export type GapType = z.infer<typeof gapTypeSchema>

export const companySchema = z.object({
  name: z.string().min(1),
  demo: z.literal(true),
  roles: z.array(z.string().min(1)).min(1),
  steps: z.array(z.object({ id: z.string().min(1), ownerRole: z.string().min(1).nullable() })).min(1),
})
export type Company = z.infer<typeof companySchema>

const evidenceSchema = z.array(z.array(z.string().min(1)).min(1)).min(1)
export const expectedSchema = z.object({
  gaps: z.array(z.object({ id: z.string().min(1), type: gapTypeSchema, summary: z.string().min(1), evidence: evidenceSchema })),
  lookAlikes: z.array(z.object({ id: z.string().min(1), summary: z.string().min(1), evidence: evidenceSchema })),
})
export type Expected = z.infer<typeof expectedSchema>

export type SopUnit = { kind: 'sop'; id: string; doc: string; title: string; text: string }
export type LineUnit = { kind: 'line'; id: string; doc: string; speaker: string; who: 'Q' | 'A'; text: string }
export type Unit = SopUnit | LineUnit

export type Sources = { company: Company; units: Unit[]; speakers: Record<string, string> }
