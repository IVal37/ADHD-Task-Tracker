// Moves changes between the device and a Remote. It knows nothing about Supabase or sign-in.
import { db } from './db.ts'
import { getLocal, setLocal, type Account } from './local.ts'
import { Rejected, type Remote, type RemoteRow, type RemoteTable } from './remote.ts'
import { defaults, getSetting } from './settings.ts'
import { applyDayStart, deviceTimeZone } from './today.ts'
import type { OutboxRow, RepeatRow, TaskRow } from './types.ts'

const BATCH = 500
const OVERLAP = 2 * 60_000
const STALE = 30 * 24 * 60 * 60_000
const STAMPS = ['created_at', 'updated_at', 'done_at', 'deleted_at']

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

/** A server row as this device stores it: no owner, and times written the way the app writes them. */
function localRow<T>(row: RemoteRow): T {
  const out: Record<string, unknown> = { ...row }
  delete out.user_id
  for (const key of STAMPS) if (out[key]) out[key] = new Date(out[key] as string).toISOString()
  return out as T
}

/**
 * Brings the server's changes here. A row with a change still waiting to be sent is left alone.
 * After 30 days away, the server may have removed rows for good, so its copy replaces this one.
 */
export async function pull(remote: Remote, now: Date = new Date()): Promise<void> {
  const [cursor, pulledAt] = await Promise.all([getLocal('pull_cursor'), getLocal('pulled_at')])
  const stale = !!pulledAt && now.getTime() - Date.parse(pulledAt) > STALE
  const since = cursor && !stale ? new Date(Date.parse(cursor) - OVERLAP).toISOString() : null

  const [profile, repeats, tasks] = await Promise.all([
    remote.profile(), remote.rows('repeats', since), remote.rows('tasks', since),
  ])

  await db.transaction('rw', [db.tasks, db.repeats, db.settings, db.outbox], async () => {
    const waiting = await db.outbox.toArray()
    const pending = new Set(waiting.filter(e => e.table !== 'profile').map(e => e.row_id))
    const fresh = (rows: RemoteRow[]) => rows.filter(r => !pending.has(r.id))

    if (stale) {
      const kept = new Set([...repeats, ...tasks].map(r => r.id))
      for (const table of [db.repeats, db.tasks]) {
        const ids = await table.toCollection().primaryKeys()
        await table.bulkDelete(ids.filter(id => !kept.has(id) && !pending.has(id)))
      }
    }
    await db.repeats.bulkPut(fresh(repeats).map(r => localRow<RepeatRow>(r)))
    await db.tasks.bulkPut(fresh(tasks).map(r => localRow<TaskRow>(r)))

    const held = new Set(waiting.filter(e => e.table === 'profile').flatMap(e => Object.keys(e.patch)))
    if (!held.has('day_start_hour')) await applyDayStart(profile.day_start_hour, now)
    for (const key of ['nudge_at', 'rest_on'] as const) {
      if (!held.has(key) && await getSetting(key) !== profile[key]) await db.settings.put({ key, value: profile[key] })
    }

    // If a row was left alone, ask for it again next time.
    const all = [...repeats, ...tasks]
    if (all.every(r => !pending.has(r.id))) {
      // Not Math.max(...all): a very long history has more rows than a call takes arguments.
      const newest = all.reduce((max, r) => Math.max(max, Date.parse(r.updated_at)), cursor ? Date.parse(cursor) : 0)
      if (newest) await setLocal('pull_cursor', new Date(newest).toISOString())
    }
    await setLocal('pulled_at', now.toISOString())
  })

  // The server sends the nudge by this zone, so it follows the device that synced last.
  const zone = deviceTimeZone()
  if (profile.timezone !== zone) await remote.updateProfile({ timezone: zone })
}

/**
 * The first sign-in on this device: everything here is queued for upload, repeats before their copies.
 * An account that already holds tasks keeps its own settings; a new one takes this device's.
 */
export async function adopt(remote: Remote, account: Account): Promise<{ isNew: boolean }> {
  const [theirRepeats, theirTasks] = await Promise.all([remote.rows('repeats', null), remote.rows('tasks', null)])
  const isNew = !theirRepeats.length && !theirTasks.length

  await db.transaction('rw', [db.tasks, db.repeats, db.settings, db.outbox], async () => {
    await setLocal('account', account)
    await setLocal('needs_sign_in', false)
    const inserts = (table: RemoteTable, rows: (TaskRow | RepeatRow)[]): OutboxRow[] =>
      rows.map(row => ({ table, row_id: row.id, op: 'insert', patch: row }))
    const [dayStart, nudgeAt, restOn] = await Promise.all([
      getSetting('day_start_hour'), getSetting('nudge_at'), getSetting('rest_on'),
    ])
    const settings = isNew ? { day_start_hour: dayStart, nudge_at: nudgeAt, rest_on: restOn } : {}
    await db.outbox.bulkAdd([
      ...inserts('repeats', await db.repeats.toArray()),
      ...inserts('tasks', await db.tasks.toArray()),
      { table: 'profile', row_id: 'me', op: 'update', patch: { timezone: deviceTimeZone(), ...settings } },
    ])
  })
  return { isNew }
}

/**
 * Signing out: the account's tasks and settings leave this device. What is only about the device
 * stays: folded sections, whether speech works here, and that first run is over.
 */
export async function clearDevice(now: Date = new Date()): Promise<void> {
  await db.transaction('rw', [db.tasks, db.repeats, db.checkins, db.outbox, db.settings], async () => {
    await Promise.all([db.tasks.clear(), db.repeats.clear(), db.checkins.clear(), db.outbox.clear()])
    await db.settings.bulkDelete([
      'account', 'needs_sign_in', 'pull_cursor', 'pulled_at', 'doing', 'skipped', 'nudge_at', 'rest_on',
    ])
    await applyDayStart(defaults.day_start_hour, now)
    await setLocal('first_run', 'done')
  })
}
