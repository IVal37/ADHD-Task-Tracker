import { beforeEach, expect, test } from 'vitest'
import { clearCheckin, currentCheckin, markOffered, saveCheckin, startAvoiding, stopAvoiding } from './checkins.ts'
import { db } from './db.ts'
import { loadDoing, loadNow, passOver, setRestDay, startDoing, takeStopped } from './now.ts'
import { addTask, completeTask } from './tasks.ts'
import { setSignedIn } from './write.ts'

const today = '2026-12-08'
const now = new Date('2026-12-08T20:00:00Z')
const answers = { energy: 1, mood: 'stressed', minutes: 5 } as const
const add = async (text: string) => (await addTask(text, today, now))!.taskId!
const task = async (id: string) => (await db.tasks.get(id))!

beforeEach(async () => {
  setSignedIn(false)
  await db.delete()
  await db.open()
})

test('Something else counts one skip per task per day, and passes for the check-in', async () => {
  const id = await add('one')
  await saveCheckin(answers, today, now)
  await passOver([id], today, now)
  expect((await task(id)).skips).toBe(1)
  expect((await currentCheckin(today, now))!.passed).toEqual([id])

  await saveCheckin(answers, today, now)
  expect((await currentCheckin(today, now))!.passed).toEqual([])
  await passOver([id], today, now)
  expect((await task(id)).skips).toBe(1)
  expect((await currentCheckin(today, now))!.passed).toEqual([id])

  await passOver([id], '2026-12-09', now)
  expect((await task(id)).skips).toBe(2)
})

test('avoiding is kept with the check-in, and Undo or Start again removes it', async () => {
  await saveCheckin(answers, today, now)
  await startAvoiding('taxes', now)
  await markOffered()
  expect(await currentCheckin(today, now)).toMatchObject({ avoiding: 'taxes', avoid_since: now.toISOString(), offered: true })

  await stopAvoiding()
  const after = (await currentCheckin(today, now))!
  expect(after.avoiding).toBeUndefined()
  expect(after).toMatchObject({ avoid_since: null, offered: false })

  await clearCheckin()
  expect(await currentCheckin(today, now)).toBeUndefined()
})

test('Doing is remembered until it is left, and reported stopped once', async () => {
  const id = await add('one')
  expect(await takeStopped()).toBe(false)
  await startDoing(id, 20, now)
  expect(await loadDoing()).toMatchObject({ doing: { task_id: id, minutes: 20 }, task: { title: 'one' } })
  expect(await takeStopped()).toBe(true)
  expect(await takeStopped()).toBe(false)
})

test('the rest day is queued for the server, and nothing about the check-in ever is', async () => {
  setSignedIn(true)
  const id = await add('one')
  await saveCheckin(answers, today, now)
  await passOver([id], today, now)
  await startAvoiding(id, now)
  await markOffered()
  await startDoing(id, 5, now)
  await completeTask(id, now)
  await stopAvoiding()
  await clearCheckin()
  await setRestDay(today)
  await loadNow(today)

  const queued = await db.outbox.toArray()
  expect(queued.at(-1)).toMatchObject({ table: 'profile', patch: { rest_on: today } })
  for (const secret of ['energy', 'mood', 'stressed', 'avoid', 'passed', 'checkin']) {
    expect(JSON.stringify(queued), secret).not.toContain(secret)
  }
})
