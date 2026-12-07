import { expect, test } from 'vitest'
import { isCurrent } from './checkin.ts'
import { localDay } from './repeats.ts'

const LA = 'America/Los_Angeles'
const check = (iso: string) => ({ at: iso, day: localDay(new Date(iso), LA, 4) })
const still = (from: string, to: string) => isCurrent(check(from), new Date(to), localDay(new Date(to), LA, 4))

test('answers last 3 hours', () => {
  expect(still('2026-12-07T18:00:00Z', '2026-12-07T20:59:00Z')).toBe(true)
  expect(still('2026-12-07T18:00:00Z', '2026-12-07T21:00:00Z')).toBe(false)
})

test('they end when the day turns over at 4 am, not at midnight', () => {
  expect(still('2026-12-08T07:30:00Z', '2026-12-08T09:00:00Z')).toBe(true) // 11:30 pm to 1 am
  expect(still('2026-12-08T11:00:00Z', '2026-12-08T12:00:00Z')).toBe(false) // 3 am to 4 am
})
