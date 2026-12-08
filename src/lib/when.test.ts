import { expect, test } from 'vitest'
import { rowWhen } from './when.ts'

const today = '2026-12-07'
const once = (due_on: string | null) => rowWhen({ repeat_id: null, due_on, expires_on: null }, today)
const copy = (expires_on: string) => rowWhen({ repeat_id: 'r', due_on: null, expires_on }, today)

test('a one-time task shows how close its date is', () => {
  expect(once(null)).toBeNull()
  expect(once(today)).toMatchObject({ unit: 'today', until: false })
  expect(once('2026-12-08')).toMatchObject({ unit: 'tomorrow' })
  expect(once('2026-12-13')).toMatchObject({ unit: 'weekday' })
  expect(once('2026-12-14')).toMatchObject({ unit: 'date' })
})

test('a past date reads as today, never as overdue', () => {
  expect(once('2026-11-01')).toMatchObject({ unit: 'today' })
})

test("a repeat's copy says until when, unless that is today", () => {
  expect(copy(today)).toBeNull()
  expect(copy('2026-12-09')).toMatchObject({ unit: 'weekday', until: true })
  expect(copy('2027-01-06')).toMatchObject({ unit: 'date', until: true })
})
