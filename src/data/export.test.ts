import { beforeEach, expect, test } from 'vitest'
import { saveCheckin } from './checkins.ts'
import { db } from './db.ts'
import { exportData } from './export.ts'
import { deleteRepeat } from './repeats.ts'
import { addTask, completeTask } from './tasks.ts'

const today = '2026-12-07'
const now = new Date('2026-12-07T20:00:00Z')

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('exports tasks, repeats and settings, without check-ins or anything deleted', async () => {
  const done = (await addTask('call mom', today, now))!.taskId!
  await completeTask(done, now)
  await addTask('take meds every day', today, now)
  const gone = (await addTask('trash every day', today, now))!.repeatId!
  await deleteRepeat(gone, now)
  await saveCheckin({ energy: 1, mood: 'low', minutes: 5 }, today)

  const file = await exportData(now)
  expect(file.tasks.map(t => [t.title, t.status]).sort()).toEqual([['call mom', 'done'], ['take meds', 'open']])
  expect(file.repeats.map(r => r.title)).toEqual(['take meds'])
  expect(file.settings).toEqual({ day_start_hour: 4, nudge_at: null, rest_on: null })
  expect(JSON.stringify(file)).not.toMatch(/energy|mood/)
})
