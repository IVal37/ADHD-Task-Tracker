import { expect, test } from 'vitest'
import { barSteps } from './doing.ts'

const start = '2026-12-08T10:00:00.000Z'
const after = (seconds: number) => Date.parse(start) + seconds * 1000

test('one step for each whole minute, and no further than full', () => {
  expect(barSteps(start, after(0), 5)).toBe(0)
  expect(barSteps(start, after(59), 5)).toBe(0)
  expect(barSteps(start, after(60), 5)).toBe(1)
  expect(barSteps(start, after(299), 5)).toBe(4)
  expect(barSteps(start, after(3600), 5)).toBe(5)
})

test('a clock moved backwards shows an empty bar', () => {
  expect(barSteps(start, after(-120), 5)).toBe(0)
})
