import type { SupabaseClient } from '@supabase/supabase-js'
import { Rejected, type Remote, type RemoteRow } from './remote.ts'
import type { Profile } from './settings.ts'

// Under the API's limit of 1000 rows a request, so a short page always means the last one.
const PAGE = 500

// Postgres classes 22 (bad data) and 23 (broken constraint) fail the same way every time.
// The message can quote the row, so only the code goes any further.
function check<T extends { error: { code?: string } | null }>(result: T): T {
  const code = result.error?.code
  if (code && /^2[23]/.test(code)) throw new Rejected(code)
  if (result.error) throw new Error(`sync failed ${code ?? ''}`.trim())
  return result
}

export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  return {
    async insert(table, rows) {
      check(await client.from(table).upsert(rows, { onConflict: 'id', ignoreDuplicates: true }))
    },
    async update(table, id, patch, ifOpen) {
      const query = client.from(table).update(patch).eq('id', id)
      check(await (ifOpen ? query.eq('status', 'open') : query))
    },
    async updateProfile(patch) {
      check(await client.from('profiles').update(patch).eq('id', userId))
    },
    async rows(table, since) {
      const all: RemoteRow[] = []
      // Paged by id: a row changed in the meantime keeps its place, so none are skipped.
      for (let last: string | null = null; ;) {
        let query = client.from(table).select('*').order('id').limit(PAGE)
        if (since) query = query.gt('updated_at', since)
        if (last) query = query.gt('id', last)
        const page = (check(await query).data ?? []) as RemoteRow[]
        all.push(...page)
        if (page.length < PAGE) return all
        last = page[page.length - 1].id
      }
    },
    async profile() {
      const query = client.from('profiles').select('day_start_hour, nudge_at, rest_on').eq('id', userId).single()
      return check(await query).data as Profile
    },
  }
}
