// src/lib/list.ts. Pure. What List shows, and in what order (SPEC 3.3).
import { localDay, type Repeat } from './repeats.ts'

export const SECTIONS = ['daily', 'weekly', 'monthly', 'once'] as const
export type Section = (typeof SECTIONS)[number]
export const ROWS_AT_REST = 5

type ListTask = {
  id: string; repeat_id: string | null; status: string; created_at: string; important: boolean
  due_on: string | null; expires_on: string | null; hidden_until: string | null; deleted_at: string | null
}

/** Custom intervals go under Daily up to 6 days, Weekly from 7 to 27, and Monthly from 28. */
export function sectionOf(repeat: Repeat | undefined): Section {
  if (!repeat) return 'once'
  if (repeat.freq !== 'interval') return repeat.freq
  const days = repeat.interval_days!
  return days < 7 ? 'daily' : days < 28 ? 'weekly' : 'monthly'
}

const onList = (t: ListTask, today: string) =>
  t.status === 'open' && !t.deleted_at && (!t.hidden_until || t.hidden_until <= today)

// Due date, then important, then oldest. No date sorts last.
function order(a: ListTask, b: ListTask): number {
  const day = (t: ListTask) => t.due_on ?? t.expires_on ?? '9999-12-31'
  return day(a).localeCompare(day(b)) || Number(b.important) - Number(a.important)
    || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
}

/**
 * Four sections, always in the same order. `keep` holds rows that just left the list,
 * so they stay in place while Undo is offered. They are not counted.
 */
export function listSections<T extends ListTask>(
  tasks: T[], repeats: Repeat[], today: string, keep: ReadonlySet<string> = new Set(),
) {
  const rules = new Map(repeats.map(r => [r.id, r]))
  const shown = tasks.filter(t => keep.has(t.id) || onList(t, today)).sort(order)
  return SECTIONS.map(key => {
    const rows = shown.filter(t => sectionOf(t.repeat_id ? rules.get(t.repeat_id) : undefined) === key)
    return { key, rows, count: rows.filter(t => onList(t, today)).length }
  })
}

/** Finished on the user's day, newest first. */
export function doneToday<T extends { status: string; done_at: string | null; deleted_at: string | null }>(
  tasks: T[], today: string, timeZone: string, dayStartHour: number,
): T[] {
  return tasks
    .filter(t => t.status === 'done' && !t.deleted_at && t.done_at
      && localDay(new Date(t.done_at), timeZone, dayStartHour) === today)
    .sort((a, b) => b.done_at!.localeCompare(a.done_at!))
}
