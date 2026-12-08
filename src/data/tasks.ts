import { v4 as uuidv4 } from 'uuid'
import { parseCapture, type RepeatDraft } from '../lib/capture.ts'
import { withGuess } from '../lib/guess.ts'
import { firstOccurrence } from '../lib/repeats.ts'
import { suggest, type CheckIn } from '../lib/suggest.ts'
import { db } from './db.ts'
import { refreshRepeats } from './refresh.ts'
import { repeatRow, taskRow, type TaskRow } from './types.ts'
import { commit } from './write.ts'

const TITLE_LIMIT = 300 // matches the SQL check

/** One field, one action. Saves a one-time task or a repeat, whichever the words mean. */
export async function addTask(text: string, today: string, now: Date = new Date()): Promise<void> {
  const { title: parsed, due_on, repeat } = parseCapture(text, today)
  const title = parsed.slice(0, TITLE_LIMIT)
  if (!title) return
  if (repeat) return createRepeat({ ...repeat, title }, today, now)
  const row = taskRow({ id: uuidv4(), title, due_on }, now)
  await commit([db.tasks], async log => {
    await db.tasks.add(row)
    log({ table: 'tasks', row_id: row.id, op: 'insert', patch: row })
  })
}

export async function createRepeat(
  draft: RepeatDraft & { title: string },
  today: string,
  now: Date = new Date(),
): Promise<void> {
  const row = repeatRow({ ...draft, id: uuidv4() }, now)
  row.starts_on = firstOccurrence(row, today)
  await commit([db.repeats], async log => {
    await db.repeats.add(row)
    log({ table: 'repeats', row_id: row.id, op: 'insert', patch: row })
  })
  // A separate write, so the repeat is queued before its first copy. Refresh also runs on every open.
  await refreshRepeats(today, now)
}

export function completeTask(id: string, now: Date = new Date()): Promise<void> {
  const patch = { status: 'done' as const, done_at: now.toISOString(), updated_at: now.toISOString() }
  return commit([db.tasks], async log => {
    if (await db.tasks.update(id, patch)) log({ table: 'tasks', row_id: id, op: 'update', patch })
  })
}

export async function openTasks(): Promise<TaskRow[]> {
  const open = await db.tasks.where('status').equals('open').toArray()
  return open.filter(t => !t.deleted_at)
}

export async function suggestionsFor(checkin: CheckIn, today: string, passed?: ReadonlySet<string>) {
  return suggest((await openTasks()).map(withGuess), checkin, today, passed)
}
