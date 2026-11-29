import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Replay } from '../score/replay.ts'
import { loadDecisions, rulesOf, saveDecisions, type Decisions } from './model.ts'
import { Brain } from './screens/Brain.tsx'
import { Overview } from './screens/Overview.tsx'
import { Questions } from './screens/Questions.tsx'
import { RuleScreen } from './screens/RuleScreen.tsx'
import { Source } from './screens/Source.tsx'

const storage = (): Storage => window.localStorage
const route = (): string[] => window.location.hash.replace(/^#\/?/, '').split('/').map((part) => {
  try {
    return decodeURIComponent(part)
  } catch {
    return ''
  }
})

export function App({ replay }: { replay: Replay | null }) {
  const [path, setPath] = useState(route)
  const [decisions, setDecisions] = useState<Decisions>(() => loadDecisions(storage))
  const [stored, setStored] = useState(true)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  useEffect(() => {
    const onChange = (): void => setPath(route())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  // Keyboard and screen reader users land on the new screen, except on first load.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    // A source screen scrolls to its cited part by itself.
    if (path[0] !== 'source') window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [path])
  const rules = useMemo(() => (replay ? rulesOf(replay.gaps) : []), [replay])
  const update = (next: Decisions): void => {
    setDecisions(next)
    setStored(saveDecisions(storage, next))
  }

  if (!replay) return <Frame main={main} label="No run has been recorded yet."><h1 className="title">Company Brain</h1><p>Nothing has been run yet, so there is nothing to show.</p></Frame>

  const [page, id, extra] = path
  const rule = rules.find((r) => r.key === id)
  const label = `${replay.published ? 'Replay of a recorded run' : 'Replay of a local tuning run (not published)'} on ${replay.date.slice(0, 10)}`
  return (
    <Frame main={main} label={label}>
      {!stored && <p role="status" className="note">This browser does not allow saving, so your decisions last until you close the page.</p>}
      {page === 'rule' && rule ? <RuleScreen key={rule.key} replay={replay} rule={rule} decisions={decisions} onChange={update} />
        : page === 'source' && id ? <Source replay={replay} id={id} statement={extra} />
        : page === 'brain' ? <Brain replay={replay} rules={rules} decisions={decisions} onReset={() => update({})} />
        : page === 'questions' ? <Questions replay={replay} />
        : <Overview replay={replay} rules={rules} decisions={decisions} />}
    </Frame>
  )
}

function Frame({ label, main, children }: { label: string; main: React.RefObject<HTMLElement | null>; children: ReactNode }) {
  return (
    <>
      <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); main.current?.focus() }}>Skip to content</a>
      <div className="labels"><span>Demo data, invented company</span><span>{label}</span></div>
      <header className="mast">
        <a href="#/" className="brand">Company Brain</a>
        <nav aria-label="Main">
          <a href="#/">Gaps</a>
          <a href="#/questions">Interview questions</a>
          <a href="#/brain">The brain</a>
        </nav>
      </header>
      <main ref={main} tabIndex={-1} id="main">{children}</main>
    </>
  )
}
