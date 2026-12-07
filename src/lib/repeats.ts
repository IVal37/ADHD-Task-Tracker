// src/lib/repeats.ts. Pure. Days are 'YYYY-MM-DD' strings in the user's local day.
import { v5 as uuidv5 } from 'uuid'

export type Repeat = {
  id: string; title: string; freq: 'daily' | 'weekly' | 'monthly' | 'interval'
  weekdays: number[]; month_day: number | null; interval_days: number | null
  starts_on: string; paused: boolean; deleted_at: string | null
}
export type Occurrence = { id: string; repeat_id: string; period_start: string; expires_on: string }
type Existing = { id: string; repeat_id: string | null; expires_on: string | null; status: string }

const ms = (d: string) => Date.parse(d + 'T00:00:00Z')
export const addDays = (d: string, n: number) => new Date(ms(d) + n * 864e5).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 864e5)
const weekday = (d: string) => new Date(ms(d)).getUTCDay()

/** The user's day. At 1 am with a 4 am day start, it is still yesterday. */
export function localDay(now: Date, timeZone: string, dayStartHour: number): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(x => [x.type, x.value]))
  const day = `${p.year}-${p.month}-${p.day}`
  return Number(p.hour) < dayStartHour ? addDays(day, -1) : day
}

/** Day 31 becomes the last day of shorter months. */
function monthlyDate(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10)
}

/** First day of the period that contains `today`, or null if nothing is live today. */
export function periodStart(r: Repeat, today: string): string | null {
  let start: string | null = null
  if (r.freq === 'daily') {
    start = !r.weekdays.length || r.weekdays.includes(weekday(today)) ? today : null
  } else if (r.freq === 'weekly') {
    start = addDays(today, -((weekday(today) - r.weekdays[0] + 7) % 7))
  } else if (r.freq === 'monthly') {
    const t = new Date(ms(today)), y = t.getUTCFullYear(), m = t.getUTCMonth()
    const thisMonth = monthlyDate(y, m, r.month_day!)
    start = thisMonth <= today ? thisMonth : monthlyDate(y, m - 1, r.month_day!)
  } else {
    const n = r.interval_days!
    start = addDays(r.starts_on, Math.floor(daysBetween(r.starts_on, today) / n) * n)
  }
  return start && start >= r.starts_on ? start : null
}

export function periodEnd(r: Repeat, start: string): string {
  if (r.freq === 'daily') return start
  if (r.freq === 'weekly') return addDays(start, 6)
  if (r.freq === 'interval') return addDays(start, r.interval_days! - 1)
  const s = new Date(ms(start))
  return addDays(monthlyDate(s.getUTCFullYear(), s.getUTCMonth() + 1, r.month_day!), -1)
}

/** Use for starts_on when creating a repeat (from = today) or rescheduling one (from = tomorrow). */
export function firstOccurrence(r: Repeat, from: string): string {
  for (let i = 0, d = from; i < 32; i++, d = addDays(d, 1)) {
    if (periodStart({ ...r, starts_on: from }, d) === d) return d
  }
  return from
}

/** Run on open, on focus and when the local day changes. Safe to run any number of times. */
export function refresh(repeats: Repeat[], tasks: Existing[], today: string) {
  const have = new Set(tasks.map(t => t.id))
  const create: Occurrence[] = []
  for (const r of repeats) {
    if (r.paused || r.deleted_at) continue
    const start = periodStart(r, today)
    if (!start) continue
    const id = uuidv5(start, r.id)           // same id on every device
    if (!have.has(id)) create.push({ id, repeat_id: r.id, period_start: start, expires_on: periodEnd(r, start) })
  }
  const off = new Set(repeats.filter(r => r.paused || r.deleted_at).map(r => r.id))
  const lapse = tasks
    .filter(t => t.status === 'open' && t.repeat_id && (t.expires_on! < today || off.has(t.repeat_id)))
    .map(t => t.id)
  return { create, lapse }
}
