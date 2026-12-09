// Turns days and rules into words from copy.ts.
import { copy } from '../copy.ts'
import type { Repeat } from '../lib/repeats.ts'
import type { When } from '../lib/when.ts'

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(copy.locale, { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))

export function whenText(when: When): string {
  const word = when.unit === 'today' ? copy.when.today
    : when.unit === 'tomorrow' ? copy.when.tomorrow
    : when.unit === 'weekday' ? format(when.day, { weekday: 'short' })
    : format(when.day, { month: 'short', day: 'numeric' })
  return when.until ? copy.when.until(word) : word
}

export const longDay = (day: string) => format(day, { weekday: 'long', month: 'short', day: 'numeric' })

export const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const

export function ruleText(rule: Repeat): string {
  const days = [...rule.weekdays].sort().join()
  if (rule.freq === 'weekly') return copy.rule.weekly(copy.rule.days[rule.weekdays[0]])
  if (rule.freq === 'monthly') return copy.rule.monthly(rule.month_day!)
  if (rule.freq === 'interval') return copy.rule.interval(rule.interval_days!)
  if (!days) return copy.rule.daily
  if (days === '1,2,3,4,5') return copy.rule.weekdays
  if (days === '0,6') return copy.rule.weekends
  return MONDAY_FIRST.filter(d => rule.weekdays.includes(d)).map(d => copy.rule.days[d]).join(', ')
}
