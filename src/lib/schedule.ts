// src/lib/schedule.ts. Pure. What changing a repeat's schedule does to it and to its copy (SPEC 3.4).
import { addDays, firstOccurrence, periodStart, type Repeat } from './repeats.ts'

export type Schedule = Pick<Repeat, 'freq' | 'weekdays' | 'month_day' | 'interval_days'>
export type Copy = { id: string; period_start: string; expires_on: string }
/** A rule and its latest copy, as they were before any change. */
export type Before = { rule: Repeat; copy: Copy | null }

type Occurrence = {
  id: string; repeat_id: string | null; period_start: string | null; expires_on: string | null; deleted_at: string | null
}

export function latestCopy<T extends Occurrence>(tasks: T[], repeatId: string): (T & Copy) | null {
  let latest: (T & Copy) | null = null
  for (const t of tasks) {
    if (t.repeat_id !== repeatId || t.deleted_at || !t.period_start || !t.expires_on) continue
    if (!latest || t.period_start > latest.period_start) latest = t as T & Copy
  }
  return latest
}

export function sameSchedule(a: Schedule, b: Schedule): boolean {
  if (a.freq !== b.freq) return false
  if (a.freq === 'monthly') return a.month_day === b.month_day
  if (a.freq === 'interval') return a.interval_days === b.interval_days
  return [...a.weekdays].sort().join() === [...b.weekdays].sort().join()
}

/**
 * Worked out from `before` every time, so choosing the first schedule again puts everything back.
 * `expires_on` is the new last day of the copy, or null if there is no current copy to change.
 */
export function reschedule(before: Before, next: Schedule, today: string) {
  const { rule, copy } = before
  const current = copy && copy.expires_on >= today ? copy : null
  if (sameSchedule(rule, next)) return { starts_on: rule.starts_on, expires_on: current?.expires_on ?? null }

  let from = addDays(today, 1)
  // A rule counted in days keeps its gap from the last copy.
  if (next.freq === 'interval' && copy) {
    const due = addDays(copy.period_start, next.interval_days!)
    if (due > from) from = due
  }
  const starts_on = firstOccurrence({ ...rule, ...next }, from)
  const last = addDays(starts_on, -1)
  return { starts_on, expires_on: current ? (current.expires_on < last ? current.expires_on : last) : null }
}

/** The next day after `today` on which a new copy appears. */
export function nextOccurrence(rule: Repeat, today: string): string | null {
  // 400 covers the longest gap: a rule that starts up to a year out.
  for (let i = 1, day = addDays(today, 1); i <= 800; i++, day = addDays(day, 1)) {
    if (periodStart(rule, day) === day) return day
  }
  return null
}
