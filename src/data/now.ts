// What Now reads and writes. Check-in state and Doing stay on the device; only task and profile fields sync.
import { currentCheckin } from './checkins.ts'
import { countEvent } from './counts.ts'
import { db } from './db.ts'
import { getLocal, setLocal } from './local.ts'
import { getSetting, setSetting } from './settings.ts'
import { dayStartHour as startHour } from './today.ts'
import { change, commit } from './write.ts'

/** Everything Now reads, in one query, so a live subscription redraws it after any write. */
export async function loadNow(today: string) {
  const [tasks, session, restOn, dayStartHour] = await Promise.all([
    db.tasks.toArray(), currentCheckin(today), getSetting('rest_on'), startHour(),
  ])
  return { tasks, session, restOn, dayStartHour }
}

/** "Something else": passes these for this check-in, and counts one skip per task per day. */
export function passOver(taskIds: string[], today: string, now: Date = new Date()): Promise<void> {
  return commit([db.tasks, db.checkins, db.settings], async log => {
    const session = await db.checkins.get('current')
    if (session) await db.checkins.update('current', { passed: [...new Set([...session.passed, ...taskIds])] })

    const stored = await getLocal('skipped')
    const counted = stored?.day === today ? stored.ids : []
    for (const id of taskIds.filter(id => !counted.includes(id))) {
      const task = await db.tasks.get(id)
      if (task) await change(db.tasks, 'tasks', id, { skips: task.skips + 1 }, log, now)
    }
    await setLocal('skipped', { day: today, ids: [...new Set([...counted, ...taskIds])] })
  })
}

/** Synced as `rest_on`, because the server sends the nudge. Null ends the rest day. */
export const setRestDay = (day: string | null) => setSetting('rest_on', day)

/** Any Start: a suggestion, the avoid offer, or a rest day. */
export async function startDoing(taskId: string, minutes: number, now: Date = new Date()): Promise<void> {
  await setLocal('doing', { task_id: taskId, started_at: now.toISOString(), minutes })
  countEvent('started')
}

export const stopDoing = () => setLocal('doing', null)

/** True once if Doing was left without Done, by Stop here, the back button or a closed app. */
export function takeStopped(): Promise<boolean> {
  return db.transaction('rw', db.settings, async () => {
    if (!await getLocal('doing')) return false
    await stopDoing()
    return true
  })
}

export async function loadDoing() {
  const doing = await getLocal('doing')
  const task = doing ? await db.tasks.get(doing.task_id) : undefined
  return { doing, task }
}
