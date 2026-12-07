import type { Table, UpdateSpec } from 'dexie'
import { v4 as uuidv4 } from 'uuid'
import { anchoredRule, parseCapture, type Kind, type RepeatDraft } from '../lib/capture.ts'
import { withGuess } from '../lib/guess.ts'
import { addDays, firstOccurrence } from '../lib/repeats.ts'
import { suggest, type CheckIn } from '../lib/suggest.ts'
import { db } from './db.ts'
import { refreshRepeats } from './refresh.ts'
import { repeatRow, taskRow, type RepeatRow, type TaskRow } from './types.ts'
import { commit, type Log } from './write.ts'

const TEXT_LIMIT = 300 // matches the SQL checks

/**
 * What a capture became. `taskId` is the one-time task, kept even while a repeat stands in for it,
 * so choosing One time again restores it. `repeatId` is the repeat, if there is one now.
 */
export type Saved = { title: string; taskId: string | null; repeatId: string | null }

/** One field, one action. Saves a one-time task or a repeat, whichever the words mean. */
export async function addTask(text: string, today: string, now: Date = new Date()): Promise<Saved | null> {
  const { title: parsed, due_on, repeat } = parseCapture(text, today)
  const title = parsed.slice(0, TEXT_LIMIT)
  if (!title) return null
  if (repeat) return { title, taskId: null, repeatId: await createRepeat({ ...repeat, title }, today, now) }
  return { title, taskId: await createTask({ title, due_on }, now), repeatId: null }
}

async function createTask(fields: Pick<TaskRow, 'title'> & Partial<TaskRow>, now: Date): Promise<string> {
  const row = taskRow({ ...fields, id: uuidv4() }, now)
  await commit([db.tasks], async log => {
    await db.tasks.add(row)
    log({ table: 'tasks', row_id: row.id, op: 'insert', patch: row })
  })
  return row.id
}

export async function createRepeat(
  draft: RepeatDraft & { title: string } & Partial<RepeatRow>,
  today: string,
  now: Date = new Date(),
): Promise<string> {
  const row = repeatRow({ ...draft, id: uuidv4() }, now)
  row.starts_on = firstOccurrence(row, today)
  await commit([db.repeats], async log => {
    await db.repeats.add(row)
    log({ table: 'repeats', row_id: row.id, op: 'insert', patch: row })
  })
  // A separate write, so the repeat is queued before its first copy. Refresh also runs on every open.
  await refreshRepeats(today, now)
  return row.id
}

/** Writes and queues only what changed. Call inside commit(). */
async function change<T extends { updated_at: string }>(
  table: Table<T, string>, name: 'tasks' | 'repeats', id: string, fields: Partial<T>, log: Log, now: Date,
): Promise<void> {
  const row = await table.get(id)
  if (!row) return
  const changed = Object.entries(fields).filter(([key, value]) => row[key as keyof T] !== value)
  if (!changed.length) return
  const patch = { ...Object.fromEntries(changed), updated_at: now.toISOString() }
  await table.update(id, patch as unknown as UpdateSpec<T>)
  log({ table: name, row_id: id, op: 'update', patch })
}

const changeTask = (id: string, fields: Partial<TaskRow>, now: Date) =>
  commit([db.tasks], log => change(db.tasks, 'tasks', id, fields, log, now))

export const completeTask = (id: string, now: Date = new Date()) =>
  changeTask(id, { status: 'done', done_at: now.toISOString() }, now)

/** Undoes Done and Not needed. */
export const reopenTask = (id: string, now: Date = new Date()) =>
  changeTask(id, { status: 'open', done_at: null }, now)

/** A repeat still returns next period. */
export const notNeeded = (id: string, now: Date = new Date()) => changeTask(id, { status: 'dropped' }, now)

export type Passed = Pick<TaskRow, 'hidden_until' | 'skips'>

/** Hides until tomorrow and counts one pass. Returns what to restore, or null if already hidden. */
export function notToday(id: string, today: string, now: Date = new Date()): Promise<Passed | null> {
  return commit([db.tasks], async log => {
    const row = await db.tasks.get(id)
    if (!row || (row.hidden_until && row.hidden_until > today)) return null
    await change(db.tasks, 'tasks', id, { hidden_until: addDays(today, 1), skips: row.skips + 1 }, log, now)
    return { hidden_until: row.hidden_until, skips: row.skips }
  })
}

export const undoNotToday = (id: string, before: Passed, now: Date = new Date()) => changeTask(id, before, now)

export type Details = Partial<Pick<TaskRow, 'first_step' | 'minutes' | 'effort' | 'important' | 'due_on'>>

export function editTask(id: string, details: Details, now: Date = new Date()): Promise<void> {
  const fields = { ...details }
  if (fields.first_step !== undefined) fields.first_step = fields.first_step?.trim().slice(0, TEXT_LIMIT) || null
  return changeTask(id, fields, now)
}

export type RuleField = 'first_step' | 'minutes' | 'effort' | 'important'

/** "Every time": the repeat takes these fields from its copy, so the next copy has them. */
export function applyToRule(taskId: string, keys: RuleField[], now: Date = new Date()): Promise<void> {
  return commit([db.tasks, db.repeats], async log => {
    const task = await db.tasks.get(taskId)
    if (!task?.repeat_id) return
    const fields = Object.fromEntries(keys.map(key => [key, task[key]]))
    await change(db.repeats, 'repeats', task.repeat_id, fields, log, now)
  })
}

/** Soft-deletes the repeat and any copy still open. */
function removeRepeat(id: string, now: Date): Promise<void> {
  const gone = { deleted_at: now.toISOString() }
  return commit([db.tasks, db.repeats], async log => {
    await change(db.repeats, 'repeats', id, gone, log, now)
    const copies = await db.tasks.where('repeat_id').equals(id).toArray()
    for (const copy of copies) {
      if (copy.status === 'open') await change(db.tasks, 'tasks', copy.id, gone, log, now)
    }
  })
}

/**
 * The One time, Daily, Weekly, Monthly choice. A task is never turned into a copy in place:
 * copy ids come from the repeat, so refresh would make a second one.
 */
export async function setKind(saved: Saved, kind: Kind, today: string, now: Date = new Date()): Promise<Saved> {
  const { title, taskId, repeatId } = saved
  const source: TaskRow | RepeatRow | undefined =
    repeatId ? await db.repeats.get(repeatId) : await db.tasks.get(taskId!)
  if (!source) return saved
  const { effort, minutes, hands_on, important, first_step } = source
  const details = { title, effort, minutes, hands_on, important, first_step }

  if (kind === 'once') {
    if (!repeatId) return saved
    await removeRepeat(repeatId, now)
    if (!taskId) return { title, taskId: await createTask(details, now), repeatId: null }
    await changeTask(taskId, { deleted_at: null }, now)
    return { title, taskId, repeatId: null }
  }
  if (repeatId) await removeRepeat(repeatId, now)
  // One already finished stays in the record.
  else if ((source as TaskRow).status === 'open') await changeTask(taskId!, { deleted_at: now.toISOString() }, now)
  const id = await createRepeat({ ...anchoredRule(kind, today), ...details }, today, now)
  return { title, taskId, repeatId: id }
}

export async function openTasks(): Promise<TaskRow[]> {
  const open = await db.tasks.where('status').equals('open').toArray()
  return open.filter(t => !t.deleted_at)
}

export async function suggestionsFor(checkin: CheckIn, today: string, passed?: ReadonlySet<string>) {
  return suggest((await openTasks()).map(withGuess), checkin, today, passed)
}
