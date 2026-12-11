import { useEffect, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from '../ui/saveNote.ts'
import { loadDoing, stopDoing } from '../data/now.ts'
import { completeTask } from '../data/tasks.ts'
import { barSteps } from '../lib/doing.ts'
import { Capture } from '../ui/Capture.tsx'
import { leaveDoing, markFinished } from '../ui/doingRoute.ts'
import { useLive } from '../ui/useLive.ts'
import { useWakeLock } from '../ui/useWakeLock.ts'

const DONE_MS = 200
// A write that didn't go through says so, in the one shared line.
const report = couldntSave

/** One task and nothing else: no tabs, no capture bar. */
export function Doing() {
  const data = useLive(loadDoing)
  const [now, setNow] = useState(() => Date.now())
  const [numbers, setNumbers] = useState(false)
  const [adding, setAdding] = useState(false)
  const [typing, setTyping] = useState(false)
  const [saved, setSaved] = useState('')
  // What was on screen when Done was tapped, so it stays put while the button moves.
  const [finished, setFinished] = useState<typeof data>()
  const leaving = useRef(false)
  useWakeLock()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const { doing, task } = finished ?? data ?? {}
  // Finished, dropped or deleted elsewhere. A copy that lapses mid-task stays: it was started.
  const gone = !!data && !finished
    && (!doing || !task || !!task.deleted_at || task.status === 'done' || task.status === 'dropped')

  useEffect(() => {
    if (!gone || leaving.current) return
    leaving.current = true
    stopDoing().then(leaveDoing).catch(report)
  }, [gone])

  if (gone || !doing || !task) return <main className="screen doing" aria-busy="true" />

  const finish = () => {
    if (finished) return
    setFinished(data)
    // With reduced motion there is no movement to wait for.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const moved = still ? Promise.resolve() : new Promise(done => window.setTimeout(done, DONE_MS))
    // Only a saved Done leaves. The write is to this device, so it is quick.
    Promise.all([completeTask(task.id), moved])
      .then(stopDoing)
      .then(() => {
        markFinished()
        leaveDoing()
      })
      .catch((error: unknown) => {
        setFinished(undefined)
        report(error)
      })
  }

  const steps = barSteps(doing.started_at, now, doing.minutes)
  const minutes = copy.doing.minutes(steps, doing.minutes)

  return (
    <main className="screen doing">
      <h1 className="task-name">{task.title}</h1>
      {task.first_step && <p>{copy.doing.first(task.first_step)}</p>}
      {/* No numbers unless tapped. The bar is a button for that; a screen reader gets the progress beside it. */}
      <button type="button" className="bar" aria-label={copy.doing.showMinutes} aria-pressed={numbers} onClick={() => setNumbers(!numbers)}>
        <span className="bar-track"><span className="bar-fill" style={{ width: `${(steps / doing.minutes) * 100}%` }} /></span>
      </button>
      <span
        className="visually-hidden" role="progressbar" aria-label={copy.doing.time}
        aria-valuemin={0} aria-valuemax={doing.minutes} aria-valuenow={steps} aria-valuetext={minutes}
      />
      {numbers && <p className="quiet small">{minutes}</p>}
      <button type="button" className="lit-button" data-dim={typing || undefined} data-pressed={!!finished || undefined} onClick={finish}>
        {copy.done}
      </button>
      <div className="between">
        <button type="button" className="link" onClick={leaveDoing}>{copy.stopHere}</button>
        <button type="button" className="link" aria-expanded={adding} onClick={() => { setAdding(!adding); setSaved('') }}>
          {copy.capture.shortcut}
        </button>
      </div>
      {adding && (
        <Capture focus onTyping={setTyping} onSaved={title => { setAdding(false); setSaved(copy.capture.saved(title)) }} />
      )}
      <p className="quiet small" role="status">{saved}</p>
    </main>
  )
}
