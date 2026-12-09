import { beforeEach, expect, test } from 'vitest'
import { db } from './db.ts'
import { firstRunStep } from './firstRun.ts'
import { setLocal } from './local.ts'
import { addTask, createRepeat } from './tasks.ts'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('a fresh device starts at the thought, or at installing on an iPhone tab', async () => {
  expect(await firstRunStep(false)).toBe('thought')
  expect(await firstRunStep(true)).toBe('install')
})

test('a device with tasks or repeats has no first run', async () => {
  await addTask('one', '2026-12-08')
  expect(await firstRunStep(true)).toBe('done')
  await db.tasks.clear()
  await createRepeat({ title: 'two', freq: 'daily', weekdays: [], month_day: null, interval_days: null, starts_on: '2026-12-08' }, '2026-12-08')
  await db.tasks.clear()
  expect(await firstRunStep(false)).toBe('done')
})

test('a reload resumes the stored step, even once something is saved', async () => {
  await addTask('one', '2026-12-08')
  await setLocal('first_run', 'repeats')
  expect(await firstRunStep(false)).toBe('repeats')
})
