// Writes the static data the demo reads. Uses saved runs only: no AI, no holdout files.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSources } from '../shared/parse.ts'
import { loadRecords } from '../shared/records.ts'
import { runSchema } from '../shared/run.ts'
import { savedScoreSchema, type Replay } from './replay.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')

function savedScore(set: 'dev' | 'holdout'): Replay['scores']['dev'] {
  const file = join(root, 'runs', set, 'score.json')
  return existsSync(file) ? savedScoreSchema.parse(JSON.parse(readFileSync(file, 'utf8'))) : null
}

function build(): Replay | null {
  // A local tuning run is used only while nothing is published, and is labeled as one.
  const published = join(root, 'runs/dev/run.json')
  const tuning = join(root, 'out/dev/run.json')
  const file = existsSync(published) ? published : existsSync(tuning) ? tuning : null
  if (!file) return null
  const run = runSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  const sources = loadSources(join(root, 'data/dev'))
  const { refunds, orders } = loadRecords(join(root, 'data/dev'))
  const byOrder = new Map(orders.map((o) => [o.id, o]))
  return {
    published: file === published,
    date: run.manifest.date,
    model: run.manifest.model,
    company: sources.company,
    speakers: sources.speakers,
    units: sources.units,
    statements: run.statements,
    checks: run.checks,
    gaps: run.gaps,
    questions: run.questions,
    rejected: run.rejected.length,
    refunds: refunds.map((r) => ({ ...r, delivered_at: byOrder.get(r.order_id ?? null)?.delivered_at ?? null, paid_by: byOrder.get(r.order_id ?? null)?.payment_method ?? null })),
    scores: { dev: savedScore('dev'), holdout: savedScore('holdout') },
  }
}

const out = join(root, 'src/site/generated')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'replay.json'), JSON.stringify(build()))
