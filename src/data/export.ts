// "Export everything". Check-in answers and what is only about this device are not part of it.
import { db } from './db.ts'
import { getSetting } from './settings.ts'

export async function exportData(now: Date = new Date()) {
  const [tasks, repeats, day_start_hour, nudge_at, rest_on] = await Promise.all([
    db.tasks.toArray(), db.repeats.toArray(),
    getSetting('day_start_hour'), getSetting('nudge_at'), getSetting('rest_on'),
  ])
  const kept = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter(r => !r.deleted_at)
  return {
    exported_at: now.toISOString(),
    settings: { day_start_hour, nudge_at, rest_on },
    repeats: kept(repeats),
    tasks: kept(tasks),
  }
}
