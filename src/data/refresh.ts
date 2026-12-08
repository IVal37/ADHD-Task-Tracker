import { refresh } from '../lib/repeats.ts'
import { db } from './db.ts'
import { taskRow } from './types.ts'
import { commit } from './write.ts'

/** Brings repeats up to date for `today`. Safe to run any number of times, including at once. */
export function refreshRepeats(today: string, now: Date = new Date()): Promise<void> {
  return commit([db.tasks, db.repeats], async log => {
    const repeats = await db.repeats.toArray()
    // Every occurrence, finished and deleted ones included, or they would be created again.
    const occurrences = await db.tasks.where('repeat_id').above('').toArray()
    const { create, lapse } = refresh(repeats, occurrences, today)

    const byId = new Map(repeats.map(r => [r.id, r]))
    const rows = create.map(o => {
      const { title, effort, minutes, hands_on, important, first_step } = byId.get(o.repeat_id)!
      return taskRow({ ...o, title, effort, minutes, hands_on, important, first_step }, now)
    })
    await db.tasks.bulkAdd(rows) // add, never put: an existing row is never overwritten
    for (const row of rows) log({ table: 'tasks', row_id: row.id, op: 'insert', patch: row })

    const patch = { status: 'lapsed' as const, updated_at: now.toISOString() }
    for (const id of lapse) {
      await db.tasks.update(id, patch)
      // if_open: a phone that was offline must not undo a completion made elsewhere.
      log({ table: 'tasks', row_id: id, op: 'update', patch, if_open: true })
    }
  })
}
