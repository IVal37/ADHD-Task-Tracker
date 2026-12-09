import { beforeEach, expect, test } from 'vitest'
import { currentCheckin, saveCheckin } from './checkins.ts'
import { nowView } from '../lib/now.ts'
import { db } from './db.ts'
import { getLocal, setLocal } from './local.ts'
import { refreshRepeats } from './refresh.ts'
import {
  addTask, applyToRule, completeTask, editTask, notNeeded, notToday, openTasks, reopenTask, setKind,
  undoNotToday,
} from './tasks.ts'
import { setSignedIn } from './write.ts'

const today = '2026-12-07'
const now = new Date('2026-12-07T20:00:00Z')
const checkin = { energy: 2, mood: 'fine', minutes: 60 } as const
const add = (text: string) => addTask(text, today, now)

/** The suggestions Now would show for what is stored. */
async function suggested() {
  const view = nowView(await db.tasks.toArray(), { ...checkin, passed: [], avoid_since: null, offered: false }, null, today)
  return view.kind === 'picks' ? view.picks : []
}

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
  const picks = await suggested()
  expect(picks).toHaveLength(1)
  expect([a.id, b.id]).not.toContain(picks[0].task.id)
  expect((await db.tasks.get(a.id))!.done_at).toBe(now.toISOString())
})

test('guesses fill gaps for suggestions but are never stored, and user values win', async () => {
  await add('dishes')
  const picks = await suggested()
  expect(picks[0].task).toMatchObject({ effort: 1, minutes: 5, hands_on: true })
  const [stored] = await openTasks()
  expect(stored).toMatchObject({ effort: null, minutes: null, hands_on: null })
  await db.tasks.update(stored.id, { effort: 3 })
  expect((await suggested())[0].task).toMatchObject({ effort: 3, minutes: 5 })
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

const saved = async (text: string) => (await add(text))!

test('choosing Daily replaces the task with a repeat and its derived copy; One time brings the task back', async () => {
  const task = await saved('call mom tomorrow')
  const daily = await setKind(task, 'daily', today, now)
  const [copy] = await openTasks()
  expect(await openTasks()).toHaveLength(1)
  expect(copy).toMatchObject({ title: 'call mom', repeat_id: daily.repeatId, due_on: null, expires_on: today })

  await refreshRepeats(today, now)
  expect(await openTasks()).toHaveLength(1)

  const back = await setKind(daily, 'once', today, now)
  expect(await openTasks()).toMatchObject([{ id: task.taskId, due_on: '2026-12-08', repeat_id: null }])
  expect((await db.repeats.get(daily.repeatId!))!.deleted_at).not.toBeNull()
  expect(back).toMatchObject({ taskId: task.taskId, repeatId: null })
})

test('switching between repeats leaves one live repeat and one copy', async () => {
  let thing = await saved('stretch')
  for (const kind of ['daily', 'weekly', 'monthly'] as const) thing = await setKind(thing, kind, today, now)
  expect((await db.repeats.toArray()).filter(r => !r.deleted_at)).toMatchObject([{ freq: 'monthly', month_day: 7 }])
  expect(await openTasks()).toHaveLength(1)
})

test('a captured rule can be changed to One time', async () => {
  const thing = await saved('water plants every 3 days')
  await setKind(thing, 'once', today, now)
  expect(await openTasks()).toMatchObject([{ title: 'water plants', repeat_id: null }])
})

test('a task keeps its details when it becomes a repeat', async () => {
  const thing = await saved('stretch')
  await editTask(thing.taskId!, { effort: 1, minutes: 5, important: true, first_step: 'mat out' }, now)
  await setKind(thing, 'weekly', today, now)
  expect(await openTasks()).toMatchObject([{ effort: 1, minutes: 5, important: true, first_step: 'mat out' }])
})

test('Done and Not needed can both be undone', async () => {
  const { taskId } = await saved('return shoes')
  await completeTask(taskId!, now)
  await reopenTask(taskId!, now)
  expect(await db.tasks.get(taskId!)).toMatchObject({ status: 'open', done_at: null })
  await notNeeded(taskId!, now)
  expect((await db.tasks.get(taskId!))!.status).toBe('dropped')
  await reopenTask(taskId!, now)
  expect((await db.tasks.get(taskId!))!.status).toBe('open')
})

test('a dropped copy is not remade today, and the repeat returns next period', async () => {
  await add('take meds every day')
  const [copy] = await openTasks()
  await notNeeded(copy.id, now)
  await refreshRepeats(today, now)
  expect(await openTasks()).toEqual([])
  await refreshRepeats('2026-12-08', now)
  expect(await openTasks()).toHaveLength(1)
})

test('Not today hides until tomorrow and counts one pass, once a day', async () => {
  const { taskId } = await saved('return shoes')
  const before = await notToday(taskId!, today, now)
  expect(await db.tasks.get(taskId!)).toMatchObject({ hidden_until: '2026-12-08', skips: 1 })
  expect(await notToday(taskId!, today, now)).toBeNull()
  expect((await db.tasks.get(taskId!))!.skips).toBe(1)
  await undoNotToday(taskId!, before!, now)
  expect(await db.tasks.get(taskId!)).toMatchObject({ hidden_until: null, skips: 0 })
})

test('edits are queued with only the changed fields, and no change queues nothing', async () => {
  const { taskId } = await saved('return shoes')
  setSignedIn(true)
  await editTask(taskId!, { effort: 2, first_step: '  find the box  ' }, now)
  await editTask(taskId!, { effort: 2 }, now)
  const queued = await db.outbox.toArray()
  expect(queued).toHaveLength(1)
  expect(Object.keys(queued[0].patch).sort()).toEqual(['effort', 'first_step', 'updated_at'])
  expect((await db.tasks.get(taskId!))!.first_step).toBe('find the box')
})

test('"every time" copies the named fields to the repeat, so the next copy has them', async () => {
  await add('take meds every day')
  const [copy] = await openTasks()
  await editTask(copy.id, { first_step: 'fill a glass', effort: 1, important: true }, now)
  await applyToRule(copy.id, ['first_step', 'effort'], now)
  await refreshRepeats('2026-12-08', now)
  expect(await openTasks()).toMatchObject([{ first_step: 'fill a glass', effort: 1, important: false }])
})

test('device preferences are never queued', async () => {
  setSignedIn(true)
  await setLocal('folded', ['monthly'])
  await setLocal('speech_failed', true)
  expect(await getLocal('folded')).toEqual(['monthly'])
  expect(await db.outbox.count()).toBe(0)
})

test('making a finished task repeat keeps the record that it was done', async () => {
  const thing = await saved('stretch')
  await completeTask(thing.taskId!, now)
  await setKind(thing, 'daily', today, now)
  expect(await db.tasks.get(thing.taskId!)).toMatchObject({ status: 'done', deleted_at: null })
  expect(await openTasks()).toHaveLength(1)
})
