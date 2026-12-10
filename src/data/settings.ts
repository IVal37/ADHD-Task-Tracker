import { db } from './db.ts'
import { commit } from './write.ts'

/** The fields that will sync to `profiles`. */
export type Profile = { day_start_hour: number; nudge_at: string | null; rest_on: string | null }

export const defaults: Profile = { day_start_hour: 4, nudge_at: null, rest_on: null }

export async function getSetting<K extends keyof Profile>(key: K): Promise<Profile[K]> {
  const row = await db.settings.get(key)
  return row ? (row.value as Profile[K]) : defaults[key]
}

export function setSetting<K extends keyof Profile>(key: K, value: Profile[K]): Promise<void> {
  return commit([db.settings], async log => {
    await db.settings.put({ key, value })
    log({ table: 'profile', row_id: 'me', op: 'update', patch: { [key]: value } })
  })
}
