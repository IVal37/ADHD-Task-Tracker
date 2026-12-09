import { expect, test } from 'vitest'
import type { Repeat } from './repeats.ts'
import { latestCopy, nextOccurrence, reschedule, sameSchedule, type Before, type Copy, type Schedule } from './schedule.ts'

const today = '2026-12-08' // a Tuesday
const rule = (o: Partial<Repeat> = {}): Repeat => ({
  id: '10000000-0000-4000-8000-000000000001', title: 'x', freq: 'daily', weekdays: [], month_day: null,
  interval_days: null, starts_on: '2026-12-01', paused: false, deleted_at: null, ...o,
})
const copy = (period_start: string, expires_on: string): Copy => ({ id: 'c', period_start, expires_on })
const daily: Schedule = { freq: 'daily', weekdays: [], month_day: null, interval_days: null }
const weekly = (day: number): Schedule => ({ ...daily, freq: 'weekly', weekdays: [day] })
const monthly = (month_day: number): Schedule => ({ ...daily, freq: 'monthly', month_day })
const every = (interval_days: number): Schedule => ({ ...daily, freq: 'interval', interval_days })
const before = (s: Schedule, c: Copy | null, o: Partial<Repeat> = {}): Before => ({ rule: rule({ ...s, ...o }), copy: c })

test('daily to weekly starts on the day and leaves today alone', () => {
  expect(reschedule(before(daily, copy(today, today)), weekly(4), today))
    .toEqual({ starts_on: '2026-12-10', expires_on: today })
})

test('weekly to daily cuts the current copy to today', () => {
  expect(reschedule(before(weekly(4), copy('2026-12-03', '2026-12-09')), daily, today))
    .toEqual({ starts_on: '2026-12-09', expires_on: today })
})

test('monthly on the 1st to the 20th cuts the copy to the 19th', () => {
  expect(reschedule(before(monthly(1), copy('2026-12-01', '2026-12-31')), monthly(20), today))
    .toEqual({ starts_on: '2026-12-20', expires_on: '2026-12-19' })
})

test('a rule counted in days keeps its gap from the last copy', () => {
  const from = before(every(3), copy(today, '2026-12-10'))
  expect(reschedule(from, every(5), today)).toEqual({ starts_on: '2026-12-13', expires_on: '2026-12-10' })
})

test('a shorter gap never starts before tomorrow', () => {
  const from = before(every(5), copy('2026-12-05', '2026-12-09'))
  expect(reschedule(from, every(2), today)).toEqual({ starts_on: '2026-12-09', expires_on: today })
})

test('the first schedule again puts everything back', () => {
  const from = before(weekly(4), copy('2026-12-03', '2026-12-09'), { starts_on: '2026-12-03' })
  expect(reschedule(from, daily, today).expires_on).toBe(today)
  expect(reschedule(from, weekly(4), today)).toEqual({ starts_on: '2026-12-03', expires_on: '2026-12-09' })
})

test('a copy that has ended is not touched', () => {
  expect(reschedule(before(daily, copy('2026-12-07', '2026-12-07')), weekly(4), today).expires_on).toBeNull()
  expect(reschedule(before(daily, null), weekly(4), today).expires_on).toBeNull()
})

test('the same schedule is recognised however its days are ordered', () => {
  expect(sameSchedule({ ...daily, weekdays: [5, 1] }, { ...daily, weekdays: [1, 5] })).toBe(true)
  expect(sameSchedule(weekly(1), weekly(2))).toBe(false)
  expect(sameSchedule(daily, every(2))).toBe(false)
})

test('the latest copy is the one with the latest first day, deleted ones aside', () => {
  const row = (id: string, period_start: string, deleted_at: string | null = null) =>
    ({ id, repeat_id: 'r', period_start, expires_on: period_start, deleted_at })
  const rows = [row('a', '2026-12-01'), row('b', '2026-12-05'), row('c', '2026-12-07', 'gone')]
  expect(latestCopy(rows, 'r')?.id).toBe('b')
  expect(latestCopy(rows, 'other')).toBeNull()
})

test('the next copy comes after today', () => {
  expect(nextOccurrence(rule(weekly(4)), today)).toBe('2026-12-10')
  expect(nextOccurrence(rule(daily), today)).toBe('2026-12-09')
  expect(nextOccurrence(rule({ ...every(5), starts_on: '2026-12-13' }), today)).toBe('2026-12-13')
})
