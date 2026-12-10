// What sync needs from a server. Supabase is one implementation; the tests have another on PGlite.
// A Remote always belongs to one signed-in user.
import type { Profile } from './settings.ts'

export type RemoteTable = 'tasks' | 'repeats'
export type RemoteRow = Record<string, unknown> & { id: string; updated_at: string }

/** The settings that sync, and the zone the server tells the time by. */
export type RemoteProfile = Profile & { timezone: string }

export type Remote = {
  /** Rows whose id is already there are left as they are. */
  insert(table: RemoteTable, rows: object[]): Promise<void>
  /** `ifOpen`: only while the server's copy is still open. */
  update(table: RemoteTable, id: string, patch: object, ifOpen: boolean): Promise<void>
  updateProfile(patch: object): Promise<void>
  /** Every row changed after `since`, or every row. */
  rows(table: RemoteTable, since: string | null): Promise<RemoteRow[]>
  profile(): Promise<RemoteProfile>
}

/** The server will never accept this. Anything else is worth trying again. */
export class Rejected extends Error {
  readonly code: string
  constructor(code: string) {
    super(`rejected ${code}`)
    this.code = code
  }
}
