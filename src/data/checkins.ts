// Mood and energy never leave the device, so these writes skip commit() and the outbox.
import { isCurrent } from '../lib/checkin.ts'
import type { CheckIn } from '../lib/suggest.ts'
import { countEvent } from './counts.ts'
import { db } from './db.ts'
import type { CheckinRow } from './types.ts'

export async function saveCheckin(answers: CheckIn, today: string, now: Date = new Date()): Promise<void> {
  await db.checkins.put({
    ...answers, passed: [], avoid_since: null, offered: false, id: 'current', at: now.toISOString(), day: today,
  })
  // Only that a check-in happened. The answers stay here (CLAUDE.md rule 4).
  countEvent('checked_in')
}

/** "Start again": the three questions come back, and passes and avoid mode go with the old answers. */
export async function clearCheckin(): Promise<void> {
  await db.checkins.delete('current')
}

export async function startAvoiding(taskId: string, now: Date = new Date()): Promise<void> {
  await db.checkins.update('current', { avoiding: taskId, avoid_since: now.toISOString(), offered: false })
  countEvent('avoided')
}

export async function stopAvoiding(): Promise<void> {
  await db.checkins.update('current', { avoiding: undefined, avoid_since: null, offered: false })
}

/** The offer comes once. */
export async function markOffered(): Promise<void> {
  await db.checkins.update('current', { offered: true })
}

/** Puts back what "Not today" on the offer took away. */
export async function resumeAvoiding(taskId: string, since: string): Promise<void> {
  await db.checkins.update('current', { avoiding: taskId, avoid_since: since, offered: false })
}

export async function currentCheckin(today: string, now: Date = new Date()): Promise<CheckinRow | undefined> {
  const row = await db.checkins.get('current')
  return row && isCurrent(row, now, today) ? row : undefined
}
