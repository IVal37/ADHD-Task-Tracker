import { expect, test } from 'vitest'
import { addDays, firstOccurrence, localDay, periodEnd, periodStart, refresh, type Repeat } from './repeats.ts'

const base: Repeat = {
  id: '10000000-0000-4000-8000-000000000001', title: 'x', freq: 'daily', weekdays: [], month_day: null,
  interval_days: null, starts_on: '2026-01-01', paused: false, deleted_at: null,
}
const LA = 'America/Los_Angeles'

test('the day turns over at the chosen hour, including on clock-change days', () => {
  expect(localDay(new Date('2026-12-06T09:00:00Z'), LA, 4)).toBe('2026-12-05') // 1 am
  expect(localDay(new Date('2026-12-06T12:00:00Z'), LA, 4)).toBe('2026-12-06') // 4 am
  expect(localDay(new Date('2026-12-06T08:00:00Z'), LA, 0)).toBe('2026-12-06') // midnight
  expect(localDay(new Date('2026-03-08T11:30:00Z'), LA, 4)).toBe('2026-03-08') // 4:30 am PDT
  expect(localDay(new Date('2026-11-01T11:30:00Z'), LA, 4)).toBe('2026-10-31') // 3:30 am PST
})

test('weekly on Thursday', () => {
  const r: Repeat = { ...base, freq: 'weekly', weekdays: [4] }
  expect(periodStart(r, '2026-12-06')).toBe('2026-12-03')
  expect(periodStart(r, '2026-12-10')).toBe('2026-12-10')
  expect(periodEnd(r, '2026-12-03')).toBe('2026-12-09')
  expect(firstOccurrence(r, '2026-12-07')).toBe('2026-12-10')
  expect(periodStart({ ...r, starts_on: '2026-12-10' }, '2026-12-07')).toBeNull()
})

test('monthly on the 31st uses the last day of short months', () => {
  const r: Repeat = { ...base, freq: 'monthly', month_day: 31 }
  expect(periodStart(r, '2026-02-28')).toBe('2026-02-28')
  expect(periodStart(r, '2026-02-27')).toBe('2026-01-31')
  expect(periodEnd(r, '2026-01-31')).toBe('2026-02-27')
  expect(periodEnd(r, '2026-02-28')).toBe('2026-03-30')
  expect(periodStart(r, '2027-01-05')).toBe('2026-12-31')
  expect(firstOccurrence(r, '2026-02-01')).toBe('2026-02-28')
})

test('weekdays only, and every 3 days', () => {
  const weekdays: Repeat = { ...base, weekdays: [1, 2, 3, 4, 5] }
  expect(periodStart(weekdays, '2026-12-06')).toBeNull() // Sunday
  expect(periodStart(weekdays, '2026-12-07')).toBe('2026-12-07')
  const every3: Repeat = { ...base, freq: 'interval', interval_days: 3, starts_on: '2026-12-01' }
  expect(periodStart(every3, '2026-12-06')).toBe('2026-12-04')
  expect(periodEnd(every3, '2026-12-04')).toBe('2026-12-06')
  expect(periodStart(every3, '2026-11-30')).toBeNull()
})

test('periods cover two years with no gap and no overlap', () => {
  const rules: Repeat[] = [
    base, { ...base, freq: 'weekly', weekdays: [2] }, { ...base, freq: 'monthly', month_day: 30 },
    { ...base, freq: 'interval', interval_days: 5 },
  ]
  for (const r of rules) {
    for (let i = 0, d = '2026-02-10'; i < 730; i++, d = addDays(d, 1)) {
      const start = periodStart(r, d)!, end = periodEnd(r, start), next = addDays(end, 1)
      expect(start <= d && d <= end).toBe(true)
      expect(periodStart(r, next)).toBe(next)
    }
  }
})

test('refresh can run repeatedly and missed days never pile up', () => {
  let tasks: { id: string; repeat_id: string | null; expires_on: string | null; status: string }[] = []
  const run = (day: string) => {
    const x = refresh([base], tasks, day)
    tasks = [...tasks.map(t => x.lapse.includes(t.id) ? { ...t, status: 'lapsed' } : t),
      ...x.create.map(c => ({ ...c, status: 'open' }))]
    return x
  }
  run('2026-12-01')
  expect(run('2026-12-01')).toEqual({ create: [], lapse: [] })
  run('2026-12-06')
  expect(tasks.filter(t => t.status === 'open')).toHaveLength(1)
  expect(tasks).toHaveLength(2)
  const paused = refresh([{ ...base, paused: true }], tasks, '2026-12-06')
  expect(paused.create).toHaveLength(0)
  expect(paused.lapse).toHaveLength(1)
})
