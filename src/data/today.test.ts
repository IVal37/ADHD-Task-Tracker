import { beforeEach, expect, test } from 'vitest'
import { addDays, localDay } from '../lib/repeats.ts'
import { db } from './db.ts'
import { deviceTimeZone, setDayStart, today } from './today.ts'
import { setSignedIn } from './write.ts'

// Local times, so the test means the same in any time zone. The date avoids clock changes.
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0)
const dec = (day: number) => `2026-12-${String(day).padStart(2, '0')}`

beforeEach(async () => {
  setSignedIn(false)
  await db.delete()
  await db.open()
})

test('the dates used here are local', () => {
  expect(localDay(at(8, 5), deviceTimeZone(), 4)).toBe(dec(8))
})

test('a later start never turns today back into yesterday', async () => {
  await setDayStart(6, at(8, 5))
  expect(await today(at(8, 5))).toBe(dec(8))
  expect(await today(at(8, 7))).toBe(dec(8))
  expect(await today(at(9, 5))).toBe(dec(8)) // the new start now applies
  expect(await today(at(9, 7))).toBe(addDays(dec(8), 1))
})

test('changing twice before the new start still holds the day', async () => {
  await setDayStart(6, at(8, 5))
  await setDayStart(8, at(8, 5))
  expect(await today(at(8, 5))).toBe(dec(8))
  expect(await today(at(8, 9))).toBe(dec(8))
})

test('an earlier start moves today forward at once', async () => {
  expect(await today(at(8, 2))).toBe(dec(7))
  await setDayStart(0, at(8, 2))
  expect(await today(at(8, 2))).toBe(dec(8))
})

test('the setting is queued for the profile, and the held hour is not', async () => {
  setSignedIn(true)
  await setDayStart(6, at(8, 5))
  expect((await db.outbox.toArray()).map(o => o.patch)).toEqual([{ day_start_hour: 6 }])
})
