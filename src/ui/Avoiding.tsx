import { useId, useState, type FormEvent } from 'react'
import { copy } from '../copy.ts'
import { avoidDue } from '../lib/now.ts'

type Task = { title: string; due_on: string | null; first_step: string | null }

/** The quiet line while a task is being left alone. */
export function AvoidLine({ task, today, onUndo }: { task: Task; today: string; onUndo: () => void }) {
  const due = avoidDue(task, today)
  return (
    <div className="now-line row">
      <p className="quiet">{due ? copy.now.leavingDue(task.title, copy.when[due]) : copy.now.leaving(task.title)}</p>
      <button type="button" className="link" onClick={onUndo}>{copy.undo}</button>
    </div>
  )
}

type OfferProps = { task: Task; today: string; onStart: (firstMove: string) => void; onNotToday: () => void }

/** Asked once, after two other things are done. Not lit: the suggestion above keeps the light. */
export function AvoidOffer({ task, today, onStart, onNotToday }: OfferProps) {
  const [move, setMove] = useState('')
  const id = useId()
  const due = avoidDue(task, today)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onStart(move)
  }
  return (
    <form className="now-line stack" aria-labelledby={id} onSubmit={submit}>
      <p id={id} className="strong">{copy.now.offer(task.title)}</p>
      {due && <p className="quiet small">{copy.now.offerDue(copy.when[due])}</p>}
      {!task.first_step && (
        <label className="stack">
          <span>{copy.now.firstMove}</span>
          <input className="field" value={move} maxLength={300} autoComplete="off" onChange={event => setMove(event.target.value)} />
        </label>
      )}
      <div className="between">
        <button type="submit" className="link strong">{copy.start}</button>
        <button type="button" className="link" onClick={onNotToday}>{copy.list.notToday}</button>
      </div>
    </form>
  )
}
