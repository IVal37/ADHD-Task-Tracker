// The one write path. A change and its outbox row land in the same transaction, or neither does.
import type { Table } from 'dexie'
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
