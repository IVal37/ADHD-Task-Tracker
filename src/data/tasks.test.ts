import { beforeEach, expect, test } from 'vitest'
import { currentCheckin, saveCheckin } from './checkins.ts'
import { db } from './db.ts'
import { addTask, completeTask, openTasks, suggestionsFor } from './tasks.ts'
import { setSignedIn } from './write.ts'

const today = '2026-12-07'
const now = new Date('2026-12-07T20:00:00Z')
const checkin = { energy: 2, mood: 'fine', minutes: 60 } as const
const add = (text: string) => addTask(text, today, now)

beforeEach(async () => {
  setSignedIn(false)
  await db.delete()
  await db.open()
})

test('a one-time capture saves one task, with its due date', async () => {
  await add('call mom tomorrow')
  expect(await openTasks()).toMatchObject([{ title: 'call mom', due_on: '2026-12-08', repeat_id: null, effort: null }])
  expect(await db.repeats.count()).toBe(0)
})

test('a repeating capture saves the rule and, when live today, its first copy', async () => {
  await add('take meds every day')
  const [rule] = await db.repeats.toArray()
  expect(rule).toMatchObject({ title: 'take meds', freq: 'daily', starts_on: today })
  expect(await openTasks()).toMatchObject([{ title: 'take meds', repeat_id: rule.id, expires_on: today }])
})

test('a repeat for a later day saves the rule only', async () => {
  await add('trash every thursday')
  expect(await db.repeats.toArray()).toMatchObject([{ starts_on: '2026-12-10' }])
  expect(await openTasks()).toEqual([])
})

test('blank text saves nothing, and long text is cut to what the server accepts', async () => {
  await add('   ')
  expect(await db.tasks.count()).toBe(0)
  await add('a'.repeat(400))
  expect((await openTasks())[0].title).toHaveLength(300)
})

test('finished and deleted tasks are never suggested', async () => {
  await add('return shoes')
  await add('buy stamps')
  await add('sort cables')
  const [a, b] = await openTasks()
  await completeTask(a.id, now)
  await db.tasks.update(b.id, { deleted_at: now.toISOString() })
  const { picks } = await suggestionsFor(checkin, today)
  expect(picks).toHaveLength(1)
  expect([a.id, b.id]).not.toContain(picks[0].task.id)
  expect((await db.tasks.get(a.id))!.done_at).toBe(now.toISOString())
})

test('guesses fill gaps for suggestions but are never stored, and user values win', async () => {
  await add('dishes')
  const { picks } = await suggestionsFor(checkin, today)
  expect(picks[0].task).toMatchObject({ effort: 1, minutes: 5, hands_on: true })
  const [stored] = await openTasks()
  expect(stored).toMatchObject({ effort: null, minutes: null, hands_on: null })
  await db.tasks.update(stored.id, { effort: 3 })
  expect((await suggestionsFor(checkin, today)).picks[0].task).toMatchObject({ effort: 3, minutes: 5 })
})

test('signed in, a repeat is queued before its first copy', async () => {
  setSignedIn(true)
  await add('take meds every day')
  expect((await db.outbox.orderBy('seq').toArray()).map(q => q.table)).toEqual(['repeats', 'tasks'])
})

test('check-in answers are kept on the device only, one at a time', async () => {
  setSignedIn(true)
  await saveCheckin({ energy: 1, mood: 'low', minutes: 5 }, today, now)
  await saveCheckin(checkin, today, now)
  expect(await db.checkins.count()).toBe(1)
  expect(await db.outbox.count()).toBe(0)
  expect(await currentCheckin(today, now)).toMatchObject(checkin)
  expect(await currentCheckin('2026-12-08', now)).toBeUndefined()
})
