import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from '../ui/saveNote.ts'
import { clearCheckin, markOffered, resumeAvoiding, startAvoiding, stopAvoiding } from '../data/checkins.ts'
import { loadNow, passOver, setRestDay, startDoing, takeStopped } from '../data/now.ts'
import { editTask, notToday, undoNotToday } from '../data/tasks.ts'
import { deviceTimeZone } from '../data/today.ts'
import { doneToday } from '../lib/list.ts'
import { avoidChoices, doingMinutes, nowView, offerReady } from '../lib/now.ts'
import { AvoidLine, AvoidOffer } from '../ui/Avoiding.tsx'
import { AvoidPicker } from '../ui/AvoidPicker.tsx'
import { CheckIn } from '../ui/CheckIn.tsx'
import { Door } from '../ui/Door.tsx'
import { enterDoing, takeFinished } from '../ui/doingRoute.ts'
import { focusArrival } from '../ui/useArrival.ts'
import { detailText } from '../ui/format.ts'
import { useLinger } from '../ui/useLinger.ts'
import { useLive } from '../ui/useLive.ts'
import { useReturns } from '../ui/useReturns.ts'

const UNDO_MS = 4000
const EXTRA_MINUTES = 2 // the avoid offer
// A write that didn't go through says so, in the one shared line.
const report = couldntSave

type Task = { id: string; title: string; minutes: number | null; effort: number | null; first_step: string | null }
type PutOff = { title: string; undo: () => Promise<unknown> }

const start = (taskId: string, minutes: number) => {
  startDoing(taskId, minutes).catch(report)
  enterDoing()
}

export function Now({ today, dim }: { today: string; dim: boolean }) {
  // Coming back reads again, which is when a 3-hour-old check-in is noticed. Never on a timer.
  const returns = useReturns()
  const query = useCallback(
    () => (today ? loadNow(today).then(data => ({ ...data, returns })) : Promise.resolve(null)),
    [today, returns],
  )
  const data = useLive(query)
  const [note, setNote] = useState('')
  // Said to a screen reader only: the screen already shows Done today. Set once the screen is
  // there, because a live region that arrives already filled is not read out.
  const said = useRef<HTMLParagraphElement>(null)
  const loaded = !!data
  useEffect(() => {
    if (loaded && said.current && takeFinished()) said.current.textContent = copy.now.finished
  }, [loaded])
  const [picking, setPicking] = useState(false)
  const [putOff, setPutOff] = useState<PutOff | null>(null)
  const id = useId()

  useEffect(() => {
    takeStopped().then(stopped => { if (stopped) setNote(copy.now.started) }).catch(report)
  }, [])

  const linger = useLinger(UNDO_MS, putOff ? () => setPutOff(null) : undefined, putOff)
  const undoButton = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (putOff) undoButton.current?.focus() }, [putOff])

  // After the last answer, focus moves to the task it led to.
  const justAnswered = useRef(false)
  const firstTitle = useCallback((heading: HTMLHeadingElement | null) => {
    if (!heading || !justAnswered.current) return
    justAnswered.current = false
    heading.focus()
  }, [])

  const heading = <h1 className="visually-hidden">{copy.now.screenName}</h1>
  if (!data) return <main className="screen now" aria-busy="true">{heading}</main>

  const view = nowView(data.tasks, data.session, data.restOn, today)
  const done = doneToday(data.tasks, today, deviceTimeZone(), data.dayStartHour).length
  const suggesting = view.kind === 'picks' || view.kind === 'everything' ? view : null
  const avoiding = suggesting?.avoiding
  const offering = !!avoiding && !!data.session && offerReady(data.tasks, data.session)
  const rest = () => { setRestDay(today).catch(report) }

  const startOffer = (task: Task, firstMove: string) => {
    if (firstMove.trim()) editTask(task.id, { first_step: firstMove }).catch(report)
    markOffered().catch(report)
    start(task.id, EXTRA_MINUTES)
  }
  const skipOffer = (task: Task) => {
    const since = data.session!.avoid_since!
    const written = notToday(task.id, today)
    stopAvoiding().catch(report)
    setPutOff({
      title: task.title,
      undo: () => written.then(async before => {
        if (before) await undoNotToday(task.id, before)
        await resumeAvoiding(task.id, since)
      }),
    })
    written.catch(report)
  }

  /** A task with its own Start, below the lit one. */
  const row = (task: Task, minutes: number) => (
    <div className="row">
      <p id={`${id}-${task.id}`}>{task.title}</p>
      <button type="button" className="link strong" aria-describedby={`${id}-${task.id}`} onClick={() => start(task.id, minutes)}>
        {copy.start}
      </button>
    </div>
  )

  const lit = (task: Task, justStart: boolean) => (
    <Door dim={dim}>
      <h2 ref={firstTitle} id={`${id}-${task.id}`} className="task-name" tabIndex={-1}>{task.title}</h2>
      <p className="door-detail">{detailText(task, justStart)}</p>
      <button type="button" className="solid" aria-describedby={`${id}-${task.id}`} onClick={() => start(task.id, doingMinutes(task, justStart))}>
        {copy.start}
      </button>
    </Door>
  )

  return (
    <main className="screen now">
      {heading}
      <div className="now-top">
        {done > 0 && <p className="quiet small">{copy.list.doneToday(done)}</p>}
        <p className="small" role="status">{note}</p>
        <p ref={said} className="visually-hidden" role="status" />
      </div>

      {view.kind === 'empty' && <p className="screen-body">{copy.now.empty}</p>}
      {view.kind === 'allHidden' && <p className="screen-body">{copy.now.allHidden}</p>}

      {view.kind === 'checkin' && (
        <Door dim={dim}>
          <CheckIn today={today} onAnswered={() => { justAnswered.current = true; setPicking(false); setNote('') }} />
        </Door>
      )}

      {view.kind === 'rest' && (
        <>
          <div className="now-line row">
            <p>{copy.now.resting}</p>
            <button type="button" className="link" onClick={() => { setRestDay(null).catch(report) }}>{copy.undo}</button>
          </div>
          {view.due[0] && lit(view.due[0], false)}
          {view.due.slice(1).map(task => <div key={task.id} className="now-line">{row(task, doingMinutes(task))}</div>)}
        </>
      )}

      {suggesting && picking && (
        <Door dim={dim}>
          <AvoidPicker
            tasks={avoidChoices(data.tasks, today)}
            onPick={taskId => { setPicking(false); startAvoiding(taskId).catch(report) }}
            onBack={() => { setPicking(false); focusArrival() }}
          />
        </Door>
      )}

      {suggesting && !picking && (
        <>
          {suggesting.kind === 'picks' ? lit(suggesting.picks[0].task, suggesting.picks[0].justStart) : (
            <Door dim={dim}>
              <h2 className="task-name">{copy.now.everything}</h2>
              <p className="door-detail" />
              <button type="button" className="solid" onClick={() => { clearCheckin().catch(report) }}>{copy.now.startAgain}</button>
              <button type="button" className="link" onClick={rest}>{copy.now.restToday}</button>
            </Door>
          )}
          {suggesting.picks[1] && (
            <div className="second">
              <p className="quiet small">{suggesting.picks[1].slot === 'bigger' ? copy.now.orBigger : copy.now.orThis}</p>
              {row(suggesting.picks[1].task, doingMinutes(suggesting.picks[1].task, suggesting.picks[1].justStart))}
            </div>
          )}
          {suggesting.kind === 'picks' && (
            <div className="now-links quiet small">
              <button
                type="button" className="link"
                onClick={() => { setNote(''); passOver(suggesting.picks.map(p => p.task.id), today).catch(report) }}
              >
                {copy.now.somethingElse}
              </button>
              {!avoiding && <button type="button" className="link" onClick={() => setPicking(true)}>{copy.now.avoidingQuestion}</button>}
            </div>
          )}
          {avoiding && (offering
            ? <AvoidOffer task={avoiding} today={today} onStart={move => startOffer(avoiding, move)} onNotToday={() => skipOffer(avoiding)} />
            : <AvoidLine task={avoiding} today={today} onUndo={() => { stopAvoiding().catch(report) }} />)}
          {suggesting.dueToday.length > 0 && <p className="now-line">{copy.now.dueToday(suggesting.dueToday.map(t => t.title))}</p>}
          {suggesting.kind === 'picks' && (
            <div className="now-links quiet small">
              <button type="button" className="link" onClick={rest}>{copy.now.restToday}</button>
            </div>
          )}
        </>
      )}

      {putOff && (
        <div className="now-line row" {...linger}>
          <p className="quiet">{copy.now.putOff(putOff.title)}</p>
          <button
            ref={undoButton} type="button" className="link"
            onClick={() => { putOff.undo().then(() => setPutOff(null)).catch(report) }}
          >
            {copy.undo}
          </button>
        </div>
      )}
    </main>
  )
}
