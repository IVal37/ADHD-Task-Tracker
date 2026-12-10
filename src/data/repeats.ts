// What the Repeats screen can do to a rule, and to the copy that is on the list.
import { latestCopy, reschedule, type Before, type Schedule } from '../lib/schedule.ts'
import { db } from './db.ts'
import { refreshRepeats } from './refresh.ts'
import type { TaskRow } from './types.ts'
import { change, commit, type Log } from './write.ts'

const TEXT_LIMIT = 300 // matches the SQL checks

const copiesOf = (id: string) => db.tasks.where('repeat_id').equals(id).toArray()
const changeRule = (id: string, fields: object, log: Log, now: Date) =>
  change(db.repeats, 'repeats', id, fields, log, now)
const changeCopy = (id: string, fields: Partial<TaskRow>, log: Log, now: Date) =>
  change(db.tasks, 'tasks', id, fields, log, now)

/** The new name also goes on the current copy. An empty name is ignored. */
export function renameRepeat(id: string, name: string, today: string, now: Date = new Date()): Promise<void> {
  const title = name.trim().slice(0, TEXT_LIMIT)
  if (!title) return Promise.resolve()
  return commit([db.tasks, db.repeats], async log => {
    await changeRule(id, { title }, log, now)
    for (const t of await copiesOf(id)) {
      // A copy that a pause lapsed can still come back, so it is renamed too.
      if (t.status === 'open' || (t.status === 'lapsed' && t.expires_on! >= today)) {
        await changeCopy(t.id, { title }, log, now)
      }
    }
  })
}

/**
 * `next` may be worked out from the rule as stored, inside the write. Two quick taps then both
 * count: the second starts from the first's result, not from what the screen last showed.
 * Returning null changes nothing.
 *
 * A row can open in the moment before today's copy is made. A `before` with no copy then takes
 * the copy as it is at this first change. Returns the `before` it used: pass it to the next change.
 */
export async function setSchedule(
  next: Schedule | ((stored: Schedule) => Schedule | null), before: Before, today: string, now: Date = new Date(),
): Promise<Before> {
  const id = before.rule.id
  const used = await commit([db.tasks, db.repeats], async log => {
    const used: Before = before.copy ? before : { ...before, copy: latestCopy(await copiesOf(id), id) }
    const stored = await db.repeats.get(id)
    const schedule = typeof next === 'function' ? (stored ? next(stored) : null) : next
    if (!schedule) return used
    const { starts_on, expires_on } = reschedule(used, schedule, today)
    const { freq, weekdays, month_day, interval_days } = schedule
    await changeRule(id, { freq, weekdays, month_day, interval_days, starts_on }, log, now)
    if (used.copy && expires_on) await changeCopy(used.copy.id, { expires_on }, log, now)
    return used
  })
  await refreshRepeats(today, now)
  return used
}

export async function pauseRepeat(id: string, today: string, now: Date = new Date()): Promise<void> {
  await commit([db.repeats], log => changeRule(id, { paused: true }, log, now))
  await refreshRepeats(today, now) // lapses the open copy
}

export async function resumeRepeat(id: string, today: string, now: Date = new Date()): Promise<void> {
  await commit([db.tasks, db.repeats], async log => {
    await changeRule(id, { paused: false }, log, now)
    const copy = latestCopy(await copiesOf(id), id)
    if (copy?.status === 'lapsed' && copy.expires_on >= today) await changeCopy(copy.id, { status: 'open' }, log, now)
  })
  await refreshRepeats(today, now)
}

/** Soft-deletes the rule and any copy still open. Returns those copies' ids, for Undo. */
export function deleteRepeat(id: string, now: Date = new Date()): Promise<string[]> {
  const gone = { deleted_at: now.toISOString() }
  return commit([db.tasks, db.repeats], async log => {
    await changeRule(id, gone, log, now)
    const open = (await copiesOf(id)).filter(t => t.status === 'open' && !t.deleted_at)
    for (const t of open) await changeCopy(t.id, gone, log, now)
    return open.map(t => t.id)
  })
}

export async function restoreRepeat(id: string, removed: string[], today: string, now: Date = new Date()): Promise<void> {
  await commit([db.tasks, db.repeats], async log => {
    await changeRule(id, { deleted_at: null }, log, now)
    const paused = (await db.repeats.get(id))?.paused
    for (const copyId of removed) {
      const t = await db.tasks.get(copyId)
      if (!t) continue
      // A refresh since the delete will have lapsed it.
      const live = !paused && t.expires_on! >= today
      await changeCopy(copyId, { deleted_at: null, ...(live && { status: 'open' }) }, log, now)
    }
  })
  await refreshRepeats(today, now)
}
