// Local rows use the SQL column names, so sync can copy them as they are. user_id stays on the server.
import type { Session } from '../lib/now.ts'
import type { Repeat } from '../lib/repeats.ts'
import type { Task } from '../lib/suggest.ts'

export type TaskRow = Task & {
  status: 'open' | 'done' | 'lapsed' | 'dropped'
  repeat_id: string | null
  period_start: string | null
  first_step: string | null
  done_at: string | null
  updated_at: string
  deleted_at: string | null
}

export type RepeatRow = Repeat & {
  effort: number | null
  minutes: number | null
  hands_on: boolean | null
  important: boolean
  first_step: string | null
  created_at: string
  updated_at: string
}

/** Mood and energy stay on the device. There is one row, overwritten each time. */
export type CheckinRow = Session & { id: 'current'; at: string; day: string }

export type SettingRow = { key: string; value: unknown }

/** `checkins` is left out of `table` on purpose, so an answer can't be queued for the server. */
export type OutboxRow = {
  seq?: number
  table: 'tasks' | 'repeats' | 'profile'
  row_id: string
  op: 'insert' | 'update'
  patch: object
  if_open?: true
}

export function taskRow(fields: Pick<TaskRow, 'id' | 'title'> & Partial<TaskRow>, now: Date): TaskRow {
  const at = now.toISOString()
  return {
    repeat_id: null, period_start: null, expires_on: null, first_step: null, status: 'open',
    due_on: null, hidden_until: null, effort: null, minutes: null, hands_on: null, important: false,
    skips: 0, done_at: null, created_at: at, updated_at: at, deleted_at: null, ...fields,
  }
}

export function repeatRow(
  fields: Pick<RepeatRow, 'id' | 'title' | 'freq' | 'starts_on'> & Partial<RepeatRow>,
  now: Date,
): RepeatRow {
  const at = now.toISOString()
  return {
    weekdays: [], month_day: null, interval_days: null, paused: false, effort: null, minutes: null,
    hands_on: null, important: false, first_step: null, created_at: at, updated_at: at, deleted_at: null, ...fields,
  }
}
