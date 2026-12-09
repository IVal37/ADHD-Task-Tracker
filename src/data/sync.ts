// Moves changes between the device and a Remote. It knows nothing about Supabase or sign-in.
import { db } from './db.ts'
import { Rejected, type Remote, type RemoteTable } from './remote.ts'
import type { OutboxRow } from './types.ts'

const BATCH = 500

let queue: Promise<unknown> = Promise.resolve()

/** One sync at a time, across tabs where the browser can, so changes arrive in order. */
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return navigator.locks.request('sidedoor-sync', work) as Promise<T>
  const next = queue.then(() => work())
  queue = next.catch(() => {})
  return next
}

function send(remote: Remote, entries: OutboxRow[]): Promise<void> {
  const [{ table, op, row_id, patch, if_open }] = entries
  if (table === 'profile') return remote.updateProfile(patch)
  if (op === 'insert') return remote.insert(table as RemoteTable, entries.map(e => e.patch))
  return remote.update(table, row_id, patch, !!if_open)
}

async function sendOrDrop(remote: Remote, entry: OutboxRow): Promise<void> {
  try {
    await send(remote, [entry])
  } catch (error) {
    if (!(error instanceof Rejected)) throw error
    // It would hold up everything behind it for ever. Never log what the row says.
    console.warn(`sync dropped one ${entry.table} ${entry.op}: ${error.code}`)
  }
}

/** Sends the outbox in the order it was written. Throws when it should be tried again later. */
export async function flush(remote: Remote): Promise<void> {
  for (;;) {
    const waiting = await db.outbox.orderBy('seq').limit(BATCH).toArray()
    if (!waiting.length) return
    // A run of inserts into one table goes as one request.
    const [first] = waiting
    const end = waiting.findIndex(e => e.op !== 'insert' || e.table !== first.table)
    const run = first.op === 'insert' ? waiting.slice(0, end === -1 ? waiting.length : end) : [first]

    if (run.length === 1) await sendOrDrop(remote, first)
    else {
      try {
        await send(remote, run)
      } catch (error) {
        if (!(error instanceof Rejected)) throw error
        for (const entry of run) await sendOrDrop(remote, entry) // only the bad one is dropped
      }
    }
    await db.outbox.bulkDelete(run.map(e => e.seq!))
  }
}
