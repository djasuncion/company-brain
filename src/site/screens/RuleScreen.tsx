import { useState } from 'react'
import type { Replay } from '../../score/replay.ts'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { describeCheck, isSystemCheck, TYPE_LABEL, VERSION_LABEL } from '../labels.ts'
import { approve, decide, draftsFor, NEW_SECTION, targetsOf, versionsOf, type Choice, type Decisions, type Rule, type Version } from '../model.ts'

type Props = { replay: Replay; rule: Rule; decisions: Decisions; onChange: (next: Decisions) => void }

export function RuleScreen({ replay, rule, decisions, onChange }: Props) {
  const versions = versionsOf(rule, replay)
  const saved = decisions[rule.key]
  const pending = saved?.pending ?? null
  const approved = saved?.approved ?? null
  const last = pending ?? approved
  const [choice, setChoice] = useState<Choice | null>(last?.choice ?? null)
  const [text, setText] = useState(last?.choice === 'other' ? last.text : '')
  const [picked, setPicked] = useState(last?.choice === 'staff' ? last.text : '')
  const staff = versions.find((v) => v.kind === 'staff')?.statements ?? []
  const sop = targetsOf(rule, replay)[0]?.quotes ?? []

  const chosen = choice === 'other' ? text.trim() : choice === 'staff' ? picked || staff[0]?.quote || '' : choice === 'sop' ? sop[0] ?? '' : ''
  // The selection no longer matches the draft, so approving it would save something else.
  const outdated = pending !== null && (pending.choice !== choice || pending.text !== chosen)
  const save = (next: NonNullable<Decisions[string]>): void => onChange({ ...decisions, [rule.key]: next })
  const onDecide = (): void => {
    if (choice && chosen) save(decide(saved, { choice, text: chosen, drafts: draftsFor(rule, replay, choice, chosen) }))
  }
  const edit = (id: string, value: string): void => {
    if (saved && pending) save({ ...saved, pending: { ...pending, drafts: { ...pending.drafts, [id]: value } } })
  }
  const title = (id: string): string => (id === NEW_SECTION ? 'Draft for a new section' : `Draft for ${id.replace(':', ', section ')}`)

  return (
    <>
      <p className="eyebrow"><a href="#/">All gaps</a></p>
      <h1 className="title">{rule.name}</h1>
      <p className="note">A gap is not proof that anyone did wrong.</p>
      <ul className="gaps">
        {rule.gaps.map((g) => (
          <li key={g.id}><strong>{TYPE_LABEL[g.type]}.</strong> {g.summary}
            {g.neededStatus && <span className="small"> Status not in the system: {g.neededStatus}.</span>}
            {g.meta.length > 0 && <span className="small"> {metaText(g.meta)}</span>}
          </li>
        ))}
      </ul>
      <div className={`versions n${versions.length}`}>
        {versions.map((v) => <VersionCard key={v.kind} version={v} replay={replay} />)}
      </div>
      <section className="card decide" aria-labelledby="decide">
        <h2 className="h2" id="decide">Which version is right?</h2>
        <fieldset>
          <legend className="small">A person decides. Nothing changes until you approve the new text.</legend>
          {sop.length > 0 && <Option name="SOP" checked={choice === 'sop'} onPick={() => setChoice('sop')} text={sop[0]} />}
          {staff.length > 0 && <Option name="Staff" checked={choice === 'staff'} onPick={() => setChoice('staff')} text={staff.length === 1 ? staff[0]?.quote : undefined} />}
          {choice === 'staff' && staff.length > 1 && (
            <select className="select" aria-label="Which staff answer" value={picked || staff[0]?.quote} onChange={(e) => setPicked(e.target.value)}>
              {staff.map((s) => <option key={s.id} value={s.quote}>{`${speaker(replay, s.source)}: ${s.quote}`}</option>)}
            </select>
          )}
          <Option name="Other" checked={choice === 'other'} onPick={() => setChoice('other')} />
          {choice === 'other' && <Textarea aria-label="Your version" placeholder="Write the rule in your own words" value={text} maxLength={600} onChange={(e) => setText(e.target.value)} />}
        </fieldset>
        <Button size="lg" disabled={!choice || !chosen} onClick={onDecide}>Decide</Button>
        {pending && (
          <div className="draft">
            {Object.entries(pending.drafts).map(([id, value], i) => (
              <div key={id} className="draft-section">
                <h3>{title(id)}</h3>
                {i > 0 && <p className="small">This rule also cites this section. The template did not change it. Check that it still agrees.</p>}
                <Textarea aria-label={title(id)} value={value} maxLength={2000} disabled={outdated} onChange={(e) => edit(id, e.target.value)} />
              </div>
            ))}
            <p className="small">The draft comes from a plain template. Edit it, then approve it.</p>
            {outdated && <p className="note">You changed your choice. Press Decide again to draft it.</p>}
            <Button size="lg" onClick={() => saved && save(approve(saved, new Date().toISOString()))} disabled={outdated || Object.values(pending.drafts).some((d) => !d.trim())}>Approve and update the SOP</Button>
          </div>
        )}
        <p role="status">
          {pending
            ? approved ? 'New draft not approved. The text you approved earlier is still the live one.' : 'Decided, not approved. The SOP and the search are unchanged.'
            : approved ? <>Approved. <a href="#/brain">See it in the brain</a></> : null}
        </p>
      </section>
    </>
  )
}

const metaText = (meta: string[]): string => meta.map((id) => {
  const [, kind, name] = id.split(':')
  return kind === 'owner' ? `Owner of "${name}": nobody.` : kind === 'column' ? `Field "${name}" is missing or empty.` : ''
}).filter(Boolean).join(' ')

function speaker(replay: Replay, source: string): string {
  return replay.speakers[source.split(':')[0] ?? ''] ?? 'Staff'
}

function Option({ name, checked, onPick, text }: { name: string; checked: boolean; onPick: () => void; text?: string | undefined }) {
  return (
    <label className="option">
      <input type="radio" name="version" checked={checked} onChange={onPick} />
      <span><strong>{name}</strong>{text ? <q>{text}</q> : null}</span>
    </label>
  )
}

function VersionCard({ version, replay }: { version: Version; replay: Replay }) {
  return (
    <section className={`version ${version.kind}`} aria-label={`${VERSION_LABEL[version.kind]} version`}>
      <h2>{VERSION_LABEL[version.kind]}</h2>
      {version.statements.map((s) => (
        <figure key={s.id}>
          <blockquote><mark>{s.quote}</mark></blockquote>
          <figcaption>
            {version.kind === 'staff' && <span>{speaker(replay, s.source)} </span>}
            <a href={`#/source/${s.source}/${s.id}`}>[{s.source}]</a>
          </figcaption>
        </figure>
      ))}
      {version.checks.map((c) => (
        <figure key={c.id}>
          {isSystemCheck(c)
            ? <p className="count"><span>In the system, {describeCheck(c)}.</span></p>
            : <p className="count"><strong>{c.violations}</strong> of {c.total} refunds {describeCheck(c)}.{c.missing > 0 && <span className="small"> {c.missing} more could not be checked because a value is empty.</span>}</p>}
          <figcaption><a href={`#/source/${c.id}`}>[record query]</a></figcaption>
        </figure>
      ))}
    </section>
  )
}
