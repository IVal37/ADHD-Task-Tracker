// The one place a Date becomes a day. Everything else passes day strings around.
import { localDay } from '../lib/repeats.ts'
import { db } from './db.ts'
import { getLocal, type HeldStart } from './local.ts'
import { getSetting } from './settings.ts'
import { commit } from './write.ts'

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const inUse = (now: Date, hour: number, held: HeldStart | null) =>
  held && localDay(now, deviceTimeZone(), hour) < held.day ? held.hour : hour

/** The day start in use right now, which can lag a change to the setting. */
export async function dayStartHour(now: Date = new Date()): Promise<number> {
  const [hour, held] = await Promise.all([getSetting('day_start_hour'), getLocal('held_day_start')])
  return inUse(now, hour, held)
}

export async function today(now: Date = new Date()): Promise<string> {
  return localDay(now, deviceTimeZone(), await dayStartHour(now))
}

/** Changes the setting without ever turning today back into yesterday (SPEC 3.4). */
async function putDayStart(hour: number, now: Date): Promise<void> {
  const old = await dayStartHour(now)
  const day = localDay(now, deviceTimeZone(), old)
  const back = localDay(now, deviceTimeZone(), hour) < day
  await db.settings.bulkPut([
    { key: 'day_start_hour', value: hour },
    { key: 'held_day_start', value: back ? { hour: old, day } : null },
  ])
}

/** A change made on this device. It is sent to the server. */
export function setDayStart(hour: number, now: Date = new Date()): Promise<void> {
  return commit([db.settings], async log => {
    await putDayStart(hour, now)
    log({ table: 'profile', row_id: 'me', op: 'update', patch: { day_start_hour: hour } })
  })
}

/** A change that came from the server, or from signing out. Nothing is sent back. */
export function applyDayStart(hour: number, now: Date = new Date()): Promise<void> {
  return db.transaction('rw', db.settings, async () => {
    // Writing the same hour again would let go of a held one too early.
    if (hour !== await getSetting('day_start_hour')) await putDayStart(hour, now)
  })
}
