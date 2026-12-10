import { createClient } from 'npm:@supabase/supabase-js@2'
import { originsFrom } from '../_shared/cors.ts'
import { handler } from './handler.ts'

// Supabase provides both. The secret keys arrive as a JSON object of named keys.
const url = Deno.env.get('SUPABASE_URL')!
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve(handler({
  allowedOrigins: originsFrom(Deno.env.get('ALLOWED_ORIGINS')),
  add: async (install, day, event, n) => {
    const { data, error } = await admin.rpc('add_count', { p_install: install, p_day: day, p_event: event, p_n: n })
    if (error) throw new Error(error.code)
    return data === true
  },
  log: rows => console.log(`count: ${rows} added`),
}))
