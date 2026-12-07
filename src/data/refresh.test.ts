import { v5 as uuidv5 } from 'uuid'
import { beforeEach, expect, test } from 'vitest'
import { addDays, periodStart } from '../lib/repeats.ts'
import { db } from './db.ts'
import { refreshRepeats } from './refresh.ts'
import { today } from './today.ts'
import { repeatRow, type RepeatRow } from './types.ts'
import { setSignedIn } from './write.ts'

const first = '2026-12-07' // a Monday
const now = new Date('2026-12-07T20:00:00Z')
const id = (n: number) => `10000000-0000-4000-8000-00000000000${n}`
const rule = (n: number, o: Partial<RepeatRow>) =>
  repeatRow({ id: id(n), title: `repeat ${n}`, freq: 'daily', starts_on: first, ...o }, now)

const rules = [
  rule(1, {}),
  rule(2, { weekdays: [1, 2, 3, 4, 5] }),
  rule(3, { freq: 'weekly', weekdays: [1] }),
  rule(4, { freq: 'monthly', month_day: 31, starts_on: '2026-12-31' }),
  rule(5, { freq: 'interval', interval_days: 3 }),
  rule(6, { paused: true }),
]

beforeEach(async () => {
  setSignedIn(false)
  await db.delete()
  await db.open()
  await db.repeats.bulkAdd(rules)
})

const openFor = async (r: RepeatRow) =>
  (await db.tasks.where('repeat_id').equals(r.id).toArray()).filter(t => t.status === 'open')

/** At most one open copy of each repeat, and exactly one when it's live and not yet done. */
async function expectOneCopyEach(day: string) {
  for (const r of rules) {
    const start = r.paused ? null : periodStart(r, day)
    const current = start ? await db.tasks.get(uuidv5(start, r.id)) : undefined
    const open = await openFor(r)
    if (!start) expect(open, `${r.title} on ${day}`).toEqual([])
    else {
      expect(current, `${r.title} on ${day}`).toBeDefined()
      expect(open.map(t => t.id), `${r.title} on ${day}`).toEqual(current!.status === 'done' ? [] : [current!.id])
    }
  }
}

test('jumping the clock forward 40 days leaves one open copy of each live repeat', async () => {
  await refreshRepeats(first, now)
  await expectOneCopyEach(first)
  const later = addDays(first, 40) // a Saturday, so the weekday repeat rests
  await refreshRepeats(later, now)
  await expectOneCopyEach(later)
  expect(await openFor(rules[0])).toHaveLength(1)
  expect(await openFor(rules[1])).toHaveLength(0)
  await refreshRepeats(addDays(first, 42), now) // Monday again
  await expectOneCopyEach(addDays(first, 42))
  expect(await openFor(rules[1])).toHaveLength(1)
})

test('opening day after day for 40 days, sometimes twice and at 1 am, never piles up', async () => {
  const at = (day: string, hour: number) => {
    const [y, m, d] = day.split('-').map(Number)
    return new Date(y, m - 1, d, hour) // local time
  }
  for (let i = 0; i < 40; i++) {
    const day = addDays(first, i)
    const morning = await today(at(day, 9))
    await refreshRepeats(morning, now)
    if (i % 2) await refreshRepeats(morning, now)
    if (i % 5 === 0) {
      const [open] = await openFor(rules[0])
      await db.tasks.update(open.id, { status: 'done' })
    }
    if (i % 3 === 0) {
      const night = await today(at(addDays(day, 1), 1))
      expect(night).toBe(day)
      await refreshRepeats(night, now)
    }
    await expectOneCopyEach(day)
  }
})

test('a finished, dropped or deleted copy is never created again', async () => {
  await refreshRepeats(first, now)
  const [daily] = await openFor(rules[0])
  const [weekly] = await openFor(rules[2])
  const [interval] = await openFor(rules[4])
  await db.tasks.update(daily.id, { status: 'done' })
  await db.tasks.update(weekly.id, { status: 'dropped' })
  await db.tasks.update(interval.id, { deleted_at: now.toISOString() })
  const count = await db.tasks.count()
  await refreshRepeats(first, now)
  expect(await db.tasks.count()).toBe(count)
  expect((await db.tasks.get(daily.id))!.status).toBe('done')
  expect((await db.tasks.get(weekly.id))!.status).toBe('dropped')
  expect((await db.tasks.get(interval.id))!.deleted_at).not.toBeNull()
})

test('two refreshes at the same moment create no duplicates', async () => {
  await Promise.all([refreshRepeats(first, now), refreshRepeats(first, now)])
  expect(await db.tasks.count()).toBe(4) // daily, weekdays, weekly, interval
})

test('copies carry their repeat, and sync gets inserts and guarded lapses', async () => {
  setSignedIn(true)
  await db.repeats.update(id(1), { effort: 1, important: true, first_step: 'open the box' })
  await refreshRepeats(first, now)
  const [daily] = await openFor(rules[0])
  expect(daily).toMatchObject({ title: 'repeat 1', effort: 1, important: true, first_step: 'open the box', expires_on: first, due_on: null })
  await db.outbox.clear()
  await refreshRepeats(addDays(first, 1), now)
  const queued = await db.outbox.toArray()
  expect(queued.filter(q => q.op === 'insert')).toHaveLength(2) // daily and weekdays
  expect(queued.filter(q => q.op === 'update').every(q => q.if_open)).toBe(true)
  expect(queued.filter(q => q.op === 'update')).toHaveLength(2)
})
