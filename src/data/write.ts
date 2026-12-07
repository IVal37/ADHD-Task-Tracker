// The one write path. A change and its outbox row land in the same transaction, or neither does.
import type { Table } from 'dexie'
import { db } from './db.ts'
import type { OutboxRow } from './types.ts'

// No one can sign in until Phase 5. Its first sign-in uploads everything written before then.
let signedIn = false
export const setSignedIn = (value: boolean) => { signedIn = value }

export type Log = (entry: Omit<OutboxRow, 'seq'>) => Promise<void>

const log: Log = async entry => {
  if (signedIn) await db.outbox.add({ ...entry })
}

export function commit<T>(tables: Table[], change: (log: Log) => Promise<T>): Promise<T> {
  return db.transaction('rw', [...tables, db.outbox], () => change(log))
}
