// Mood and energy never leave the device, so these writes skip commit() and the outbox.
import { isCurrent } from '../lib/checkin.ts'
import type { CheckIn } from '../lib/suggest.ts'
import { db } from './db.ts'
import type { CheckinRow } from './types.ts'

export async function saveCheckin(answers: CheckIn, today: string, now: Date = new Date()): Promise<void> {
  await db.checkins.put({ ...answers, id: 'current', at: now.toISOString(), day: today })
}

export async function currentCheckin(today: string, now: Date = new Date()): Promise<CheckinRow | undefined> {
  const row = await db.checkins.get('current')
  return row && isCurrent(row, now, today) ? row : undefined
}
