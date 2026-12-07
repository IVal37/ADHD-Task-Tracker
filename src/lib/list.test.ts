import { expect, test } from 'vitest'
import { doneToday, listSections, sectionOf, SECTIONS } from './list.ts'
import type { Repeat } from './repeats.ts'

const today = '2026-12-07'
const rule = (o: Partial<Repeat>): Repeat => ({
  id: 'r', title: 'r', freq: 'daily', weekdays: [], month_day: null, interval_days: null,
  starts_on: today, paused: false, deleted_at: null, ...o,
})
const task = (id: string, o: Partial<Parameters<typeof listSections>[0][number] & { done_at: string }> = {}) => ({
  id, repeat_id: null, status: 'open', created_at: '2026-12-01T00:00:00Z', important: false,
  due_on: null, expires_on: null, hidden_until: null, deleted_at: null, done_at: null, ...o,
})
const ids = (rows: { id: string }[]) => rows.map(r => r.id)

test.each([
  [2, 'daily'], [6, 'daily'], [7, 'weekly'], [27, 'weekly'], [28, 'monthly'], [365, 'monthly'],
])('an interval of %i days goes under %s', (interval_days, section) => {
  expect(sectionOf(rule({ freq: 'interval', interval_days }))).toBe(section)
})

test('other rules go under their own name, and no rule means one time', () => {
  expect(sectionOf(rule({ freq: 'weekly' }))).toBe('weekly')
  expect(sectionOf(undefined)).toBe('once')
})

test('four sections in a fixed order, empty ones included', () => {
  expect(listSections([], [], today).map(s => s.key)).toEqual([...SECTIONS])
})

test('rows sort by date, then important, then oldest, with no date last', () => {
  const rows = [
    task('plain-new', { created_at: '2026-12-05T00:00:00Z' }),
    task('plain-old'),
    task('important', { important: true }),
    task('later', { due_on: '2026-12-20' }),
    task('soon', { due_on: '2026-12-08' }),
    task('past', { due_on: '2026-12-01' }),
  ]
  const once = listSections(rows, [], today)[3]
  expect(ids(once.rows)).toEqual(['past', 'soon', 'later', 'important', 'plain-old', 'plain-new'])
})

test('a copy sorts by its last day, in the section of its repeat', () => {
  const rules = [rule({ id: 'a', freq: 'weekly' })]
  const rows = [task('late', { repeat_id: 'a', expires_on: '2026-12-13' }), task('early', { repeat_id: 'a', expires_on: '2026-12-08' })]
  expect(ids(listSections(rows, rules, today)[1].rows)).toEqual(['early', 'late'])
})

test('finished, deleted and hidden rows are left out unless kept, and are never counted', () => {
  const rows = [
    task('open'), task('done', { status: 'done' }), task('gone', { deleted_at: 'x' }),
    task('tomorrow', { hidden_until: '2026-12-08' }), task('back', { hidden_until: today }),
  ]
  expect(ids(listSections(rows, [], today)[3].rows)).toEqual(['back', 'open'])
  const kept = listSections(rows, [], today, new Set(['done', 'tomorrow']))[3]
  expect(ids(kept.rows)).toEqual(['back', 'done', 'open', 'tomorrow'])
  expect(kept.count).toBe(2)
})

test("done today follows the user's day, which turns over at 4 am", () => {
  const done = (id: string, done_at: string) => task(id, { status: 'done', done_at })
  const rows = [
    done('before-4am', '2026-12-07T11:00:00Z'),   // 3 am in Los Angeles: still the 6th
    done('morning', '2026-12-07T17:00:00Z'),
    done('after-midnight', '2026-12-08T09:00:00Z'), // 1 am on the 8th: still the 7th
  ]
  expect(ids(doneToday(rows, today, 'America/Los_Angeles', 4))).toEqual(['after-midnight', 'morning'])
})
