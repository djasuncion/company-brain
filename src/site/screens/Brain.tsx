import { useState } from 'react'
import type { Replay } from '../../score/replay.ts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NEW_SECTION, searchAnswers, versionsOf, type Decisions, type Rule } from '../model.ts'

type Props = { replay: Replay; rules: Rule[]; decisions: Decisions; onReset: () => void }

export function Brain({ replay, rules, decisions, onReset }: Props) {
  const [query, setQuery] = useState('')
  const approved = rules.filter((r) => decisions[r.key]?.approved)
  const results = searchAnswers(decisions, rules, query)
  return (
    <>
      <h1 className="title">The brain</h1>
      <p className="lede">Only approved answers appear here. Each keeps its sources.</p>
      <label htmlFor="q">Search approved answers</label>
      <Input id="q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="approval, refund window" />
      <p aria-live="polite" className="small">{approved.length === 0 ? 'No answers yet. Decide and approve a rule first.' : `${results.length} ${results.length === 1 ? 'answer' : 'answers'}`}</p>
      <ul className="answers">
        {results.map(({ rule, approved: answer }) => (
          <li key={rule.key} className="card">
            <h2><a href={`#/rule/${rule.key}`}>{rule.name}</a></h2>
            {Object.entries(answer.drafts).map(([id, text]) => <p key={id} className="quote">{text}</p>)}
            <p className="small">Approved {answer.date.slice(0, 10)}. Sources: {sources(rule, replay).map((s) => <a key={s.href} className="source-link" href={s.href}>[{s.label}]</a>)}</p>
          </li>
        ))}
      </ul>
      <h2 className="h2">Changes to the SOPs</h2>
      {approved.length === 0 && <p>No changes. The SOPs are unchanged.</p>}
      {approved.flatMap((rule) => Object.entries(decisions[rule.key]?.approved?.drafts ?? {}).map(([id, after]) => {
        const section = replay.units.find((u) => u.kind === 'sop' && u.id === id)
        const before = section?.text ?? ''
        const same = section !== undefined && flat(before) === flat(after)
        return (
          <section key={`${rule.key} ${id}`} className="card diff">
            <h3>{id === NEW_SECTION ? `New section: ${rule.name}` : `${id} ${section?.kind === 'sop' ? section.title : ''}`}</h3>
            {same ? <p>No change to this section: <span className="quote">{after}</span></p> : (
              <>
                {before && <p><span className="small">Before</span><del className="quote">{before}</del></p>}
                <p><span className="small">After</span><ins className="quote">{after}</ins></p>
              </>
            )}
          </section>
        )
      }))}
      {Object.keys(decisions).length > 0 && <Button variant="outline" size="lg" onClick={onReset}>Reset all decisions</Button>}
    </>
  )
}

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim()

function sources(rule: Rule, replay: Replay): { href: string; label: string }[] {
  const all = versionsOf(rule, replay).flatMap((v) => [
    ...v.statements.map((s) => ({ href: `#/source/${s.source}`, label: s.source })),
    ...v.checks.map((c) => ({ href: `#/source/${c.id}`, label: 'record query' })),
  ])
  return [...new Map(all.map((s) => [s.href, s])).values()]
}
