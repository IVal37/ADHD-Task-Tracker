// src/lib/when.ts. Pure. The quiet label on the right of a row. The words are in copy.ts.
import { daysBetween } from './repeats.ts'

export type When = { until: boolean; unit: 'today' | 'tomorrow' | 'weekday' | 'date'; day: string }

type Dated = { repeat_id: string | null; due_on: string | null; expires_on: string | null }

export function rowWhen(task: Dated, today: string): When | null {
  const until = !!task.repeat_id
  const day = until ? task.expires_on : task.due_on
  if (!day) return null
  const away = daysBetween(today, day)
  // A copy that ends today needs no label. Nothing is ever shown as overdue.
  if (away <= 0) return until ? null : { until, unit: 'today', day }
  return { until, unit: away === 1 ? 'tomorrow' : away <= 6 ? 'weekday' : 'date', day }
}
