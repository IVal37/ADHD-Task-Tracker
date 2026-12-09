// The one Supabase client. The library is loaded on first use, so a device that never signs in
// doesn't wait for it. A build with no project keeps everything on the device.
import type { AuthError, SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const hasProject = !!(url && key)

let loading: Promise<SupabaseClient> | null = null

export function supabase(): Promise<SupabaseClient> {
  loading ??= import('@supabase/supabase-js')
    // Sign-in is by typed code, so nothing is ever read from the address.
    .then(({ createClient }) => createClient(url!, key!, { auth: { detectSessionInUrl: false } }))
    .catch((error: unknown) => {
      loading = null
      throw error
    })
  return loading
}

/** The request got no answer, as opposed to being refused. */
export const isOffline = (error: AuthError) => error.name === 'AuthRetryableFetchError'
