import { useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from '../ui/saveNote.ts'
import { UpdateLine } from '../ui/UpdateLine.tsx'
import { loadList } from '../data/list.ts'
import { deleteRepeat, restoreRepeat } from '../data/repeats.ts'
import type { RepeatRow } from '../data/types.ts'
import { repeatGroups } from '../lib/repeatList.ts'
import { latestCopy, type Before } from '../lib/schedule.ts'
import { RepeatEditor } from '../ui/RepeatEditor.tsx'
import { RepeatItem } from '../ui/RepeatItem.tsx'
import { SettingsLink } from '../ui/SettingsLink.tsx'
import { useLive } from '../ui/useLive.ts'

// A write that didn't go through says so, in the one shared line.
const report = couldntSave

export function Repeats({ today }: { today: string }) {
  const data = useLive(loadList)
  // The open row, with its rule as it was on opening. A new day closes it.
  const [open, setOpen] = useState<{ before: Before; day: string } | null>(null)
  const [deleted, setDeleted] = useState<Record<string, Promise<string[]>>>({})
  const opened = open?.day === today ? open.before : null

  const toggle = (rule: RepeatRow) => {
    if (opened?.rule.id === rule.id) setOpen(null)
    else setOpen({ day: today, before: { rule, copy: latestCopy(data!.tasks, rule.id) } })
  }
  const drop = (id: string) =>
    setDeleted(rows => Object.fromEntries(Object.entries(rows).filter(([key]) => key !== id)))
  /** The row stays where it is with Undo. The write isn't awaited before the screen changes. */
  const remove = (id: string) => {
    const written = deleteRepeat(id)
    setOpen(null)
    setDeleted(rows => ({ ...rows, [id]: written }))
    written.catch(report)
  }
  const undo = (id: string) => {
    deleted[id]?.then(removed => restoreRepeat(id, removed, today)).then(() => drop(id)).catch(report)
  }

  const ready = data && today
  const groups = ready ? repeatGroups(data.repeats, new Set(Object.keys(deleted)), opened?.rule) : []

  return (
    <main className="screen list">
      <h1 className="visually-hidden">{copy.repeats.screenName}</h1>
      <SettingsLink />
      <UpdateLine />
      {ready && groups.length === 0 && (
        <div className="screen-body stack quiet">
          <p>{copy.repeats.empty}</p>
          <p>{copy.repeats.emptyHint}</p>
        </div>
      )}
      {groups.map(group => (
        <section key={group.key} className="band">
          <h2 className="band-head heading">{copy.repeats.groups[group.key]}</h2>
          <ul>
            {group.rules.map(rule => (
              <RepeatItem
                key={rule.id} rule={rule} open={opened?.rule.id === rule.id} deleted={rule.id in deleted}
                onToggle={() => toggle(rule)} onUndo={() => undo(rule.id)} onGone={() => drop(rule.id)}
              >
                {opened?.rule.id === rule.id && (
                  <RepeatEditor rule={rule} before={opened} today={today} onDelete={() => remove(rule.id)} />
                )}
              </RepeatItem>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}
