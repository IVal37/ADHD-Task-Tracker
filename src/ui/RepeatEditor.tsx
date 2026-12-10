import { useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from './saveNote.ts'
import { pauseRepeat, renameRepeat, resumeRepeat, setSchedule } from '../data/repeats.ts'
import type { RepeatRow } from '../data/types.ts'
import { nextOccurrence, type Before } from '../lib/schedule.ts'
import { longDay } from './format.ts'
import { ScheduleEditor, type Change } from './ScheduleEditor.tsx'

// A write that didn't go through says so, in the one shared line.
const report = couldntSave

type Props = { rule: RepeatRow; before: Before; today: string; onDelete: () => void }

export function RepeatEditor({ rule, before, today, onDelete }: Props) {
  const [rescheduled, setRescheduled] = useState(false)
  const next = rescheduled && !rule.paused ? nextOccurrence(rule, today) : null

  // Changes go one after another, each from the snapshot the first one settled on.
  const queue = useRef<Promise<Before> | null>(null)
  const reschedule = (change: Change) => {
    let changed = false
    const tracked: Change = stored => {
      const next = change(stored)
      changed = next !== null
      return next
    }
    const from = queue.current ?? Promise.resolve(before)
    queue.current = from
      .then(used => setSchedule(tracked, used, today))
      .then(used => {
        if (changed) setRescheduled(true)
        return used
      })
      .catch((error: unknown) => {
        report(error)
        return from
      })
  }
  const rename = (input: HTMLInputElement) => {
    if (!input.value.trim()) input.value = rule.title
    else renameRepeat(rule.id, input.value, today).catch(report)
  }

  return (
    <div className="editor">
      <label className="stack">
        <span className="quiet small">{copy.repeats.name}</span>
        <input
          className="field" type="text" maxLength={300} defaultValue={rule.title} enterKeyHint="done"
          onBlur={event => rename(event.target)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
        />
      </label>
      <ScheduleEditor rule={rule} first={before.rule} today={today} onChange={reschedule} />
      <p className="between">
        <button
          type="button" className="link"
          onClick={() => { (rule.paused ? resumeRepeat : pauseRepeat)(rule.id, today).catch(report) }}
        >
          {rule.paused ? copy.repeats.resume : copy.repeats.pause}
        </button>
        <button type="button" className="link" onClick={onDelete}>{copy.repeats.delete}</button>
      </p>
      {/* Last, so that appearing never moves a button above it. */}
      <p className="quiet small" role="status">{next && copy.repeats.next(longDay(next))}</p>
    </div>
  )
}
