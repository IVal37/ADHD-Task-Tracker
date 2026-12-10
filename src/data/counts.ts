// Beta counts (SPEC Phase 7): how often an install does each of six things, per day. Nothing about
// the tasks, the check-in answers or the account. They wait on the device and go up as totals.
import { v4 as uuidv4 } from 'uuid'
import { db } from './db.ts'
import { getLocal, setLocal } from './local.ts'
import { hasProject, project } from './supabase.ts'
import { today } from './today.ts'

/** Keep in step with EVENTS in supabase/functions/count/handler.ts. A test checks they match. */
export const COUNT_EVENTS = ['opened', 'added', 'checked_in', 'started', 'done', 'avoided'] as const
export type CountEvent = (typeof COUNT_EVENTS)[number]

/** The server takes days this far back. Older ones are dropped here too. */
const KEEP_DAYS = 30
/** The most totals in one request, and the most for one day and event. */
const MOST = 50
const MOST_PER_ROW = 500

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** Adds one. Never throws and never holds up the tap that caused it. */
export function countEvent(event: CountEvent): void {
  if (!hasProject) return
  addCount(event).catch((error: unknown) => console.warn(error instanceof Error ? error.message : 'count failed'))
}

export async function addCount(event: CountEvent, day?: string): Promise<void> {
  const on = day ?? await today()
  await db.transaction('rw', db.settings, async () => {
    if (await getLocal('counts_off')) return
    const queue = { ...await getLocal('count_queue') }
    const key = `${on}|${event}`
    queue[key] = Math.min((queue[key] ?? 0) + 1, MOST_PER_ROW)
    for (const old of Object.keys(queue)) if (daysBetween(old.split('|')[0]!, on) > KEEP_DAYS) delete queue[old]
    await setLocal('count_queue', queue)
  })
}

export async function setCountsOff(off: boolean): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await setLocal('counts_off', off)
    if (off) await setLocal('count_queue', {})
  })
}

async function installId(): Promise<string> {
  return db.transaction('rw', db.settings, async () => {
    const known = await getLocal('install_id')
    if (known) return known
    const made = uuidv4()
    await setLocal('install_id', made)
    return made
  })
}

let sending: Promise<void> | null = null

/** Sends what is waiting. Calls made while one is sending share it. */
export function flushCounts(send: typeof fetch = fetch): Promise<void> {
  sending ??= flush(send).finally(() => { sending = null })
  return sending
}

async function flush(send: typeof fetch): Promise<void> {
  if (!hasProject || globalThis.navigator?.onLine === false || await getLocal('counts_off')) return
  const waiting = Object.entries(await getLocal('count_queue')).slice(0, MOST)
  if (!waiting.length) return
  const counts = waiting.map(([key, n]) => {
    const [day, event] = key.split('|')
    return { day, event, n }
  })
  // Plain fetch, with only the public key: functions.invoke would add the user's token.
  const response = await send(`${project.url}/functions/v1/count`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: project.key },
    body: JSON.stringify({ install_id: await installId(), counts }),
    credentials: 'omit',
  })
  // 400 will never be taken, so it is dropped rather than tried forever. Anything else waits.
  if (!response.ok && response.status !== 400) return
  await db.transaction('rw', db.settings, async () => {
    const queue = { ...await getLocal('count_queue') }
    for (const [key, n] of waiting) {
      const left = (queue[key] ?? 0) - n
      if (left > 0) queue[key] = left
      else delete queue[key]
    }
    await setLocal('count_queue', queue)
  })
}
