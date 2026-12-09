// The one write path. A change and its outbox row land in the same transaction, or neither does.
import type { Table, UpdateSpec } from 'dexie'
import { db } from './db.ts'
import type { OutboxRow } from './types.ts'

// No one can sign in until Phase 5. Its first sign-in uploads everything written before then.
let signedIn = false
export const setSignedIn = (value: boolean) => { signedIn = value }

export type Log = (entry: Omit<OutboxRow, 'seq'>) => void

// Entries are collected and written once at the end. An await that makes no database request
// would let IndexedDB commit the transaction early. Don't nest commits: the order would be lost.
export function commit<T>(tables: Table[], change: (log: Log) => Promise<T>): Promise<T> {
  return db.transaction('rw', [...tables, db.outbox], async () => {
    const queued: OutboxRow[] = []
    const result = await change(entry => { queued.push({ ...entry }) })
    if (signedIn && queued.length) await db.outbox.bulkAdd(queued)
    return result
  })
}

const same = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.join() === b.join() : a === b

/** Writes and queues only what changed. Call inside commit(). */
export async function change<T extends { updated_at: string }>(
  table: Table<T, string>, name: 'tasks' | 'repeats', id: string, fields: Partial<T>, log: Log, now: Date,
): Promise<void> {
  const row = await table.get(id)
  if (!row) return
  const changed = Object.entries(fields).filter(([key, value]) => !same(row[key as keyof T], value))
  if (!changed.length) return
  const patch = { ...Object.fromEntries(changed), updated_at: now.toISOString() }
  await table.update(id, patch as unknown as UpdateSpec<T>)
  log({ table: name, row_id: id, op: 'update', patch })
}
