// src/lib/capture.ts. Pure. A small rule-based parser, not AI. If unsure, keep the text as typed.
import { addDays, firstOccurrence, type Repeat } from './repeats.ts'

export type RepeatDraft = Pick<Repeat, 'freq' | 'weekdays' | 'month_day' | 'interval_days' | 'starts_on'>
export type Capture = { title: string; due_on: string | null; repeat: RepeatDraft | null }

type Rule = { freq: Repeat['freq']; weekdays?: number[]; month_day?: number; interval_days?: number }
type Meaning = { rule: Rule } | { due_on: string } | null

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const DAY = `(${DAYS.join('|')})`
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
const named = (name: string) => DAYS.indexOf(name.toLowerCase())

// A title ending in one of these means the date words belonged to the sentence.
const DANGLING = new Set(['a', 'about', 'after', 'an', 'and', 'before', 'black', 'each', 'every', 'for', 'from', 'good',
  'last', 'next', 'of', 'or', 'other', 'since', 'than', 'the', 'this', 'till', 'to', 'until', 'with'])

// Each phrase must end the text. The first one that matches decides.
const PHRASES: [string, (m: string[], today: string) => Meaning][] = [
  [`(?:monthly|every month) on the (\\d{1,2})(?:st|nd|rd|th)`, ([n]) => {
    const month_day = Number(n)
    return month_day >= 1 && month_day <= 31 ? { rule: { freq: 'monthly', month_day } } : null
  }],
  [`every (\\d+) days?`, ([n]) => {
    const days = Number(n)
    if (days === 1) return { rule: { freq: 'daily' } }
    return days >= 2 && days <= 365 ? { rule: { freq: 'interval', interval_days: days } } : null
  }],
  [`every ${DAY}`, ([name]) => ({ rule: { freq: 'weekly', weekdays: [named(name)] } })],
  [`(?:on weekdays|every weekday)`, () => ({ rule: { freq: 'daily', weekdays: [1, 2, 3, 4, 5] } })],
  [`on weekends`, () => ({ rule: { freq: 'daily', weekdays: [0, 6] } })],
  [`(?:every day|daily)`, () => ({ rule: { freq: 'daily' } })],
  [`weekly`, (_, today) => ({ rule: { freq: 'weekly', weekdays: [weekday(today)] } })],
  [`(?:monthly|every month)`, (_, today) => ({ rule: { freq: 'monthly', month_day: Number(today.slice(8)) } })],
  [`tomorrow`, (_, today) => ({ due_on: addDays(today, 1) })],
  [`today`, (_, today) => ({ due_on: today })],
  // A due date skips today: people say "today" when they mean today.
  [`(?:(?:on|by) )?${DAY}`, ([name], today) =>
    ({ due_on: addDays(today, ((named(name) - weekday(today) + 6) % 7) + 1) })],
]

function draft(rule: Rule, today: string): RepeatDraft {
  const r: Repeat = {
    id: '', title: '', paused: false, deleted_at: null, starts_on: today,
    freq: rule.freq, weekdays: rule.weekdays ?? [], month_day: rule.month_day ?? null,
    interval_days: rule.interval_days ?? null,
  }
  const { freq, weekdays, month_day, interval_days } = r
  return { freq, weekdays, month_day, interval_days, starts_on: firstOccurrence(r, today) }
}

export const KINDS = ['once', 'daily', 'weekly', 'monthly'] as const
export type Kind = (typeof KINDS)[number]

/** The rule behind the Daily, Weekly and Monthly choices: anchored to today. */
export function anchoredRule(kind: Exclude<Kind, 'once'>, today: string): RepeatDraft {
  if (kind === 'weekly') return draft({ freq: 'weekly', weekdays: [weekday(today)] }, today)
  if (kind === 'monthly') return draft({ freq: 'monthly', month_day: Number(today.slice(8)) }, today)
  return draft({ freq: 'daily' }, today)
}

export function parseCapture(text: string, today: string): Capture {
  const typed = text.trim()
  const asTyped: Capture = { title: typed, due_on: null, repeat: null }
  const body = typed.replace(/[.!]+$/, '')

  for (const [phrase, meaning] of PHRASES) {
    const match = new RegExp(`^(.*?)\\s+${phrase}$`, 'i').exec(body)
    if (!match) continue
    const [, before, ...groups] = match
    const title = before.replace(/[\s,;:-]+$/, '')
    const last = title.split(/\s+/).pop()!.toLowerCase()
    const found = meaning(groups, today)
    if (!found || !title || DANGLING.has(last)) return asTyped
    return 'rule' in found
      ? { title, due_on: null, repeat: draft(found.rule, today) }
      : { title, due_on: found.due_on, repeat: null }
  }
  return asTyped
}
