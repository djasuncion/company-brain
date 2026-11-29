import type { Replay } from '../../score/replay.ts'

export function Questions({ replay }: { replay: Replay }) {
  return (
    <>
      <h1 className="title">Interview questions by role</h1>
      <p className="lede">AI suggested these from the procedures and the list of roles. A person does every interview.</p>
      {replay.questions.map((q) => (
        <section key={q.role} className="card">
          <h2>{q.role}</h2>
          <p className="small">AI suggestion</p>
          <ol>{q.questions.map((text) => <li key={text}>{text}</li>)}</ol>
        </section>
      ))}
    </>
  )
}
