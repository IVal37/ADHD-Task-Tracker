// Preferences about this device only. Like check-ins, they skip commit() and the outbox,
// and Phase 5's first sign-in must not upload them.
import type { Section } from '../lib/list.ts'
import type { Theme } from '../ui/look.ts'
import { db } from './db.ts'

/** The old day start, still in use until the new one reaches `day`. See today.ts. */
export type HeldStart = { hour: number; day: string }

/** The task on the Doing screen. `minutes` is how long its bar runs. */
export type Doing = { task_id: string; started_at: string; minutes: number }

/** Tasks already counted as passed by "Something else" on `day`. */
export type Skipped = { day: string; ids: string[] }

/** The next first-run step. */
export type FirstRunStep = 'install' | 'thought' | 'repeats' | 'done'

/** Who this device syncs with. Kept when a session expires, so changes still queue. */
export type Account = { user_id: string; email: string }

type Local = {
  folded: Section[]; speech_failed: boolean; held_day_start: HeldStart | null
  doing: Doing | null; skipped: Skipped | null; first_run: FirstRunStep | null
  account: Account | null
  /** The session ended and could not be renewed. Local data stays. */
  needs_sign_in: boolean
  /** The newest `updated_at` pulled, by the server's clock. */
  pull_cursor: string | null
  /** When this device last pulled, by its own clock. */
  pulled_at: string | null
  /** Theme and lower contrast belong to the device. Sign-out keeps them. */
  theme: Theme
  lower_contrast: boolean
  /** Beta counts. A random id that is never tied to an account, so sign-out keeps it. */
  install_id: string | null
  counts_off: boolean
  /** Counts not yet sent, by `day|event`. */
  count_queue: Record<string, number>
}
const defaults: Local = {
  folded: [], speech_failed: false, held_day_start: null, doing: null, skipped: null, first_run: null,
  account: null, needs_sign_in: false, pull_cursor: null, pulled_at: null,
  theme: 'system', lower_contrast: false, install_id: null, counts_off: false, count_queue: {},
}

export async function getLocal<K extends keyof Local>(key: K): Promise<Local[K]> {
  const row = await db.settings.get(key)
  return row ? (row.value as Local[K]) : defaults[key]
}

export async function setLocal<K extends keyof Local>(key: K, value: Local[K]): Promise<void> {
  await db.settings.put({ key, value })
}
