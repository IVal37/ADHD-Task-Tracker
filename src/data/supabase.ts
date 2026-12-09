// The one Supabase client. Null when the build has no project, and then everything stays on the device.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = url && key
  // Sign-in is by typed code, so nothing is ever read from the address.
  ? createClient(url, key, { auth: { detectSessionInUrl: false } })
  : null
