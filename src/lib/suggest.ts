// src/lib/suggest.ts. Pure and deterministic. No AI, no network, works offline.
import { daysBetween } from './repeats.ts'

export type Task = {
  id: string; title: string; status: string; created_at: string
  due_on: string | null; expires_on: string | null; hidden_until: string | null
  effort: number | null; minutes: number | null; hands_on: boolean | null
  important: boolean; skips: number
}
export type CheckIn = {
  energy: 1 | 2 | 3                                   // Flat, OK, Charged
  mood: 'low' | 'stressed' | 'scattered' | 'fine'
  minutes: 5 | 20 | 60
  avoiding?: string                                   // task id
}
export type Pick = { task: Task; slot: 'easy' | 'bigger'; justStart: boolean }

const effort = (t: Task) => t.effort ?? 2
const mins = (t: Task) => t.minutes ?? 20

export function urgency(t: Task, today: string): number {
  const due = t.due_on ? daysBetween(today, t.due_on) : Infinity
  if (due <= 0) return 3
  if (due === 1) return 2
  if (due <= 3) return 1
  return t.expires_on && daysBetween(today, t.expires_on) <= 1 ? 1 : 0
}

export function suggest(tasks: Task[], c: CheckIn, today: string, passed: ReadonlySet<string> = new Set()) {
  const open = tasks.filter(t => t.status === 'open' && (!t.hidden_until || t.hidden_until <= today))
  const avoiding = open.find(t => t.id === c.avoiding)

  let capacity = Math.max(1, c.energy - (c.mood === 'low' || c.mood === 'stressed' ? 1 : 0))
  if (avoiding && c.energy >= 2) capacity = Math.min(3, capacity + 1)   // dodging one thing lends drive for another

  let pool = open.filter(t => t !== avoiding && !passed.has(t.id))
  if (avoiding) {                                     // dodge into things that matter, not busywork
    const matters = pool.filter(t => t.important || urgency(t, today) > 0)
    if (matters.length >= 2) pool = matters
  }
  const fits = pool.filter(t => mins(t) <= c.minutes)
  const justStart = fits.length === 0                 // nothing fits: offer five minutes of something
  if (!justStart) pool = fits

  const wantsHands = capacity === 1 || c.mood === 'scattered' || !!avoiding
  const weight = avoiding ? 2 : 1
  const shared = (t: Task) => (wantsHands && t.hands_on ? 1.5 : 0) - Math.min(t.skips, 3) * 0.5
  const easyScore = (t: Task) => shared(t) + 2 * (3 - effort(t)) + (mins(t) <= 5 ? 2 : mins(t) <= 20 ? 1 : 0)
    + urgency(t, today) + (t.important ? weight : 0)
  const bigScore = (t: Task) => shared(t) + 4 - 2 * Math.abs(effort(t) - capacity)
    + 1.5 * urgency(t, today) + (t.important ? 2 * weight : 0)

  const best = (list: Task[], score: (t: Task) => number) => [...list].sort((a, b) =>
    score(b) - score(a) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0]

  const picks: Pick[] = []
  const easy = best(pool, easyScore)
  if (easy) picks.push({ task: easy, slot: 'easy', justStart })
  const rest = pool.filter(t => t !== easy && effort(t) <= Math.max(2, capacity))
  const second = capacity === 1 ? best(rest, easyScore) : best(rest, bigScore)
  if (second) picks.push({ task: second, slot: effort(second) > effort(easy!) ? 'bigger' : 'easy', justStart })

  // Low energy must never hide a deadline. The screen shows these as one plain line.
  const shown = new Set(picks.map(p => p.task.id))
  const dueToday = open.filter(t => t !== avoiding && t.due_on && t.due_on <= today && !shown.has(t.id))
  return { picks, dueToday, avoiding }
}
