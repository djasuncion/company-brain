import { useState } from 'react'
import type { Replay, SavedScore } from '../../score/replay.ts'
import type { GapType } from '../../shared/types.ts'
import { Button } from '@/components/ui/button'
import { versionsOf, type Decisions, type Rule } from '../model.ts'
import { TYPE_LABEL, VERSION_LABEL } from '../labels.ts'

export function Overview({ replay, rules, decisions }: { replay: Replay; rules: Rule[]; decisions: Decisions }) {
  const [filter, setFilter] = useState<GapType | null>(null)
  const types = [...new Set(replay.gaps.map((g) => g.type))]
  const shown = rules.filter((r) => !filter || r.gaps.some((g) => g.type === filter))
  const sops = new Set(replay.units.filter((u) => u.kind === 'sop').map((u) => u.doc))
  return (
    <>
      <p className="eyebrow">{replay.company.name}, refunds</p>
      <h1 className="title">One rule, three versions</h1>
      <p className="lede">The procedure says one thing, staff say another, and the records show a third. Open a rule to see what each source says, then decide which is right. Not every rule has all three.</p>
      <p className="note">A gap is not proof that anyone did wrong.</p>
      <dl className="facts">
        <div><dt>Procedures</dt><dd>{sops.size}</dd></div>
        <div><dt>Interviews</dt><dd>{Object.keys(replay.speakers).length}</dd></div>
        <div><dt>Refund records</dt><dd>{replay.refunds.length}</dd></div>
        <div><dt>Gaps reported</dt><dd>{replay.gaps.length}</dd></div>
      </dl>
      <h2 className="h2" id="rules">Rules with gaps</h2>
      <div role="group" aria-label="Filter by gap type" className="filters">
        <Button variant="outline" size="lg" aria-pressed={filter === null} onClick={() => setFilter(null)}>All</Button>
        {types.map((t) => <Button key={t} variant="outline" size="lg" aria-pressed={filter === t} onClick={() => setFilter(t)}>{TYPE_LABEL[t]}</Button>)}
      </div>
      <p aria-live="polite" className="small">{shown.length} {shown.length === 1 ? 'rule' : 'rules'}</p>
      <ol className="rules">
        {shown.map((rule) => (
          <li key={rule.key}>
            <a href={`#/rule/${rule.key}`}>
              <span className="rule-name">{rule.name}</span>
              <span className="tags">{versionsOf(rule, replay).map((v) => <span key={v.kind} className={`tag ${v.kind}`}>{VERSION_LABEL[v.kind]}</span>)}</span>
              <span className="small">{[...new Set(rule.gaps.map((g) => TYPE_LABEL[g.type]))].join(', ')}</span>
              {decisions[rule.key] && <span className="small">{stateOf(decisions[rule.key])}</span>}
            </a>
          </li>
        ))}
      </ol>
      <h2 className="h2">How well the pipeline did</h2>
      <p>Gaps were planted in two invented companies and scored by code. The holdout company was not read while the prompts were tuned.</p>
      <div className="scores">
        <ScoreCard title="Dev company (tuned on, shown here)" score={replay.scores.dev} />
        <ScoreCard title="Holdout company (run once)" score={replay.scores.holdout} />
      </div>
      <p className="small">The case study in the project repository (docs/REPORT.md) describes every miss and false alarm.</p>
      <p className="small">Both companies were written by AI of the same model family as the pipeline, so these scores do not predict results in a real company.</p>
    </>
  )
}

function stateOf(decision: Decisions[string] | undefined): string {
  if (!decision?.pending) return 'Approved'
  return decision.approved ? 'Approved, newer draft not approved' : 'Decided, not approved'
}

function ScoreCard({ title, score }: { title: string; score: SavedScore | null }) {
  return (
    <section className="card">
      <h3>{title}</h3>
      {!score ? <p>Not run</p> : (
        <>
          <p className="big">{score.found} of {score.planted} found</p>
          <p>{score.pass ? 'Meets the pass mark' : 'Does not meet the pass mark'}</p>
          <p>Missed: {score.missed.length ? score.missed.join(', ') : 'none'}</p>
          <p>False alarms: {score.falseAlarms.length ? `${score.falseAlarms.length} (${score.falseAlarms.join(', ')} of that run)` : 'none'}</p>
          <p>Not verified by code: {score.unverified.length ? score.unverified.join(', ') : 'none'}</p>
          <p className="small">Recorded {score.date.slice(0, 10)} with {score.model}</p>
        </>
      )}
    </section>
  )
}
