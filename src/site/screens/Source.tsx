import { useEffect, useRef } from 'react'
import type { Replay } from '../../score/replay.ts'
import type { Unit } from '../../shared/types.ts'
import { canonical } from '../model.ts'
import { describeCheck, isSystemCheck } from '../labels.ts'

export function Source({ replay, id, statement }: { replay: Replay; id: string; statement?: string | undefined }) {
  if (id.startsWith('check:')) return <CheckSource replay={replay} id={id} />
  const unit = replay.units.find((u) => u.id === id)
  const quote = replay.statements.find((s) => s.id === statement && s.source === id)?.quote
  if (!unit) return <><h1 className="title">Source not found</h1><p><a href="#/">Back to all gaps</a></p></>
  const same = replay.units.filter((u) => u.doc === unit.doc)
  return (
    <>
      <Back />
      <h1 className="title">{unit.kind === 'sop' ? `Procedure ${unit.doc}` : `Interview ${unit.doc}: ${unit.speaker}`}</h1>
      <div className="doc">{same.map((u) => <UnitBlock key={u.id} unit={u} cited={u.id === id} quote={u.id === id ? quote : undefined} />)}</div>
    </>
  )
}

const Back = () => <p className="eyebrow"><a href="#/" onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back() } }}>Back</a></p>

function UnitBlock({ unit, cited, quote }: { unit: Unit; cited: boolean; quote: string | undefined }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (cited) ref.current?.scrollIntoView({ block: 'center' }) }, [cited])
  const label = unit.kind === 'sop' ? `${unit.id.split(':')[1]} ${unit.title}` : `${unit.id.split(':')[1]} ${unit.who === 'Q' ? 'Interviewer' : unit.speaker}`
  return (
    <div ref={ref} id={unit.id} className={cited ? 'unit cited' : 'unit'} {...(cited ? { 'data-cited': 'true' } : {})}>
      <p className="small">{label}{cited && <strong> (cited)</strong>}</p>
      <p className="quote">{quote ? <Marked text={unit.text} quote={quote} /> : cited ? <mark>{unit.text}</mark> : unit.text}</p>
    </div>
  )
}

/** The text is rendered as text. Whitespace is collapsed the same way the quote check does. */
function Marked({ text, quote }: { text: string; quote: string }) {
  const flat = text.replace(/\s+/g, ' ').trim()
  const part = quote.replace(/\s+/g, ' ').trim()
  const at = flat.indexOf(part)
  if (at < 0) return <>{flat}</>
  return <>{flat.slice(0, at)}<mark>{part}</mark>{flat.slice(at + part.length)}</>
}

const COLUMNS = ['id', 'amount_cents', 'delivered_at', 'requested_at', 'approved_at', 'approved_by_role', 'inspected_at', 'completed_at', 'completed_by_role', 'method', 'paid_by', 'status']

function CheckSource({ replay, id }: { replay: Replay; id: string }) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])
  const check = replay.checks.find((c) => canonical(c.id) === canonical(id))
  if (!check) return <><h1 className="title">Source not found</h1><p><a href="#/">Back to all gaps</a></p></>
  const ids = new Set(check.recordIds)
  const rows = replay.refunds.filter((r) => ids.has(`refunds:${r.id}`))
  return (
    <>
      <Back />
      <h1 className="title">Record query</h1>
      <p className="lede" data-cited="true">{isSystemCheck(check) ? `In the system, ${describeCheck(check)}.` : <><mark>{check.violations} of {check.total}</mark> refunds {describeCheck(check)}. {check.missing} could not be checked because a value is empty.</>}</p>
      <p className="small">Counted by code from the read-only export. Check <code>{check.id}</code>.</p>
      {rows.length > 0 && (
        <div className="record-rows" tabIndex={0} role="region" aria-label="Matching refunds">
          <table>
            <thead><tr>{COLUMNS.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={String(r.id)}>{COLUMNS.map((c) => <td key={c}>{r[c] === null || r[c] === undefined ? '(none)' : String(r[c]).replace('T', ' ').replace(/:\d\dZ$/, '')}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  )
}
