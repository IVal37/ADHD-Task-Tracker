import { useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from '../ui/saveNote.ts'
import { UpdateLine } from '../ui/UpdateLine.tsx'
import { loadList } from '../data/list.ts'
import { setLocal } from '../data/local.ts'
import { completeTask, notNeeded, notToday, reopenTask, setKind, undoNotToday } from '../data/tasks.ts'
import { deviceTimeZone } from '../data/today.ts'
import type { TaskRow as Task } from '../data/types.ts'
import type { Kind } from '../lib/capture.ts'
import { doneToday, listSections, ROWS_AT_REST, type Section } from '../lib/list.ts'
import { Check } from '../ui/icons.tsx'
import { RowEditor } from '../ui/RowEditor.tsx'
import { TaskRow, type Leaving } from '../ui/TaskRow.tsx'
import { useLive } from '../ui/useLive.ts'

// A write that didn't go through says so, in the one shared line.
const report = couldntSave
const toggled = <T,>(list: readonly T[], item: T) =>
  list.includes(item) ? list.filter(x => x !== item) : [...list, item]

export function List({ today }: { today: string }) {
  const data = useLive(loadList)
  const [openId, setOpenId] = useState<string | null>(null)
  const [leaving, setLeaving] = useState<Record<string, Leaving>>({})
  const [expanded, setExpanded] = useState<Section[]>([])
  const [showDone, setShowDone] = useState(false)

  const ready = data && today
  const done = ready ? doneToday(data.tasks, today, deviceTimeZone(), data.dayStartHour) : []

  const drop = (id: string) => setLeaving(rows => Object.fromEntries(Object.entries(rows).filter(([key]) => key !== id)))

  /** The row stays where it is with Undo. The write isn't awaited before the screen changes. */
  const leave = (id: string, why: Leaving['why'], undo: Leaving['undo']) => {
    setOpenId(null)
    setLeaving(rows => ({ ...rows, [id]: { why, undo } }))
  }

  const complete = (task: Task) => {
    const written = completeTask(task.id)
    leave(task.id, 'done', () => written.then(() => reopenTask(task.id)))
    written.catch(report)
  }
  const dismiss = (task: Task) => {
    const written = notNeeded(task.id)
    leave(task.id, 'passed', () => written.then(() => reopenTask(task.id)))
    written.catch(report)
  }
  const putOff = (task: Task) => {
    const written = notToday(task.id, today)
    leave(task.id, 'passed', () => written.then(before => (before ? undoNotToday(task.id, before) : undefined)))
    written.catch(report)
  }
  const repeat = (task: Task, kind: Exclude<Kind, 'once'>) => {
    const written = setKind({ title: task.title, taskId: task.id, repeatId: null }, kind, today)
    leave(task.id, 'repeats', () => written.then(saved => setKind(saved, 'once', today)))
    written.catch(report)
  }
  const undo = (id: string) => {
    leaving[id]?.undo().then(() => drop(id)).catch(report)
  }

  return (
    <main className="screen list">
      <h1 className="visually-hidden">{copy.list.screenName}</h1>
      <header className="list-head">
        {done.length > 0 && (
          <button type="button" className="strong" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {copy.list.doneToday(done.length)}
          </button>
        )}
        <a className="link quiet small" href="#/settings">{copy.settings}</a>
      </header>
      <UpdateLine />

      {showDone && done.length > 0 && (
        <ul className="band" aria-label={copy.list.doneToday(done.length)}>
          {done.map(task => (
            <li key={task.id} className="task">
              <label className="box">
                <input
                  type="checkbox" aria-label={task.title} checked
                  onChange={() => { drop(task.id); reopenTask(task.id).catch(report) }}
                />
                <Check />
              </label>
              <span className="task-title quiet">{task.title}</span>
            </li>
          ))}
        </ul>
      )}

      {ready && listSections(data.tasks, data.repeats, today, new Set(Object.keys(leaving))).map(section => {
        const folded = data.folded.includes(section.key)
        const all = expanded.includes(section.key)
        // The open row stays in view even if an edit sorts it further down.
        const shown = section.rows.filter((task, i) => all || i < ROWS_AT_REST || task.id === openId)
        const more = section.rows.length - shown.length
        return (
          <section key={section.key} className="band">
            <h2>
              <button
                type="button" className="band-head heading" aria-expanded={!folded}
                onClick={() => { setLocal('folded', toggled(data.folded, section.key)).catch(report) }}
              >
                <span>{copy.kinds[section.key]}</span>
                <span className="quiet band-count">{section.count}</span>
              </button>
            </h2>
            {!folded && (
              <>
                {section.rows.length === 0 && <p className="quiet band-empty">{copy.list.empty[section.key]}</p>}
                <ul>
                  {shown.map(task => (
                    <TaskRow
                      key={task.id} task={task} today={today} open={openId === task.id} leaving={leaving[task.id]}
                      onToggle={() => setOpenId(openId === task.id ? null : task.id)}
                      onDone={() => complete(task)}
                      onUndo={() => undo(task.id)}
                      onGone={() => drop(task.id)}
                    >
                      {openId === task.id && (
                        <RowEditor
                          task={task} rule={data.repeats.find(r => r.id === task.repeat_id)}
                          onRepeat={kind => repeat(task, kind)}
                          onNotToday={() => putOff(task)}
                          onNotNeeded={() => dismiss(task)}
                        />
                      )}
                    </TaskRow>
                  ))}
                </ul>
                {(more > 0 || (all && section.rows.length > ROWS_AT_REST)) && (
                  <button type="button" className="link" onClick={() => setExpanded(toggled(expanded, section.key))}>
                    {all ? copy.list.showFewer : copy.list.showMore(more)}
                  </button>
                )}
              </>
            )}
          </section>
        )
      })}
    </main>
  )
}
