import { expect, test } from 'vitest'
import type { Repeat } from '../lib/repeats.ts'
import { detailText, ruleText, whenText } from './format.ts'

const rule = (o: Partial<Repeat>): Repeat => ({
  id: '', title: '', freq: 'daily', weekdays: [], month_day: null, interval_days: null,
  starts_on: '2026-12-07', paused: false, deleted_at: null, ...o,
})

test.each([
  [rule({}), 'Every day'],
  [rule({ weekdays: [1, 2, 3, 4, 5] }), 'Weekdays'],
  [rule({ weekdays: [6, 0] }), 'Weekends'],
  [rule({ weekdays: [0, 3, 1] }), 'Monday, Wednesday, Sunday'],
  [rule({ freq: 'weekly', weekdays: [4] }), 'Every Thursday'],
  [rule({ freq: 'monthly', month_day: 1 }), 'Monthly on the 1st'],
  [rule({ freq: 'monthly', month_day: 22 }), 'Monthly on the 22nd'],
  [rule({ freq: 'monthly', month_day: 13 }), 'Monthly on the 13th'],
  [rule({ freq: 'interval', interval_days: 3 }), 'Every 3 days'],
])('%o reads as %s', (r, text) => { expect(ruleText(r)).toBe(text) })

test('dates read plainly', () => {
  expect(whenText({ until: true, unit: 'weekday', day: '2026-12-09' })).toBe('until Wed')
  expect(whenText({ until: false, unit: 'date', day: '2027-01-06' })).toBe('Jan 6')
  expect(whenText({ until: false, unit: 'tomorrow', day: '2026-12-08' })).toBe('tomorrow')
})

test('the line under a task leaves out what is unknown', () => {
  expect(detailText({ minutes: 5, effort: 1 }, false)).toBe('5 minutes, easy')
  expect(detailText({ minutes: 60, effort: 3 }, false)).toBe('An hour, hard')
  expect(detailText({ minutes: null, effort: 2 }, false)).toBe('Medium')
  expect(detailText({ minutes: null, effort: null }, false)).toBe('')
  expect(detailText({ minutes: 60, effort: 3 }, true)).toBe('Just 5 minutes of it')
})
