import { createClient } from 'npm:@supabase/supabase-js@2'
import { originsFrom } from '../_shared/cors.ts'
import { handler } from './handler.ts'

// Supabase provides both. The secret keys arrive as a JSON object of named keys.
const url = Deno.env.get('SUPABASE_URL')!
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve(handler({
  allowedOrigins: originsFrom(Deno.env.get('ALLOWED_ORIGINS')),
  userFor: async token => (await admin.auth.getUser(token)).data.user?.id ?? null,
  deleteUser: async id => !(await admin.auth.admin.deleteUser(id)).error,
}))
