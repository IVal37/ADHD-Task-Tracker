// Preferences about this device only. Like check-ins, they skip commit() and the outbox,
// and Phase 5's first sign-in must not upload them.
import type { Section } from '../lib/list.ts'
import { db } from './db.ts'

/** The old day start, still in use until the new one reaches `day`. See today.ts. */
export type HeldStart = { hour: number; day: string }

type Local = { folded: Section[]; speech_failed: boolean; held_day_start: HeldStart | null }
const defaults: Local = { folded: [], speech_failed: false, held_day_start: null }

export async function getLocal<K extends keyof Local>(key: K): Promise<Local[K]> {
  const row = await db.settings.get(key)
  return row ? (row.value as Local[K]) : defaults[key]
}

export async function setLocal<K extends keyof Local>(key: K, value: Local[K]): Promise<void> {
  await db.settings.put({ key, value })
}
