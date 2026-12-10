import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'
import { handler, type Device } from './handler.ts'
import { pushWith } from './push.ts'

// Supabase provides both. The secret keys arrive as a JSON object of named keys.
const url = Deno.env.get('SUPABASE_URL')!
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)

Deno.serve(handler({
  secret: Deno.env.get('NUDGE_SECRET'),
  claim: async () => {
    const { data, error } = await admin.rpc('claim_nudges')
    if (error) throw new Error(`claim failed ${error.code}`)
    return data as Device[]
  },
  push: pushWith(webpush),
  forget: async endpoint => {
    const { error } = await admin.from('push_subscriptions').delete().eq('endpoint', endpoint)
    if (error) throw new Error(`forget failed ${error.code}`)
  },
}))
