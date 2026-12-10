import { createClient } from 'npm:@supabase/supabase-js@2'
import { originsFrom } from '../_shared/cors.ts'
import { handler } from './handler.ts'
import { groq } from './speech.ts'

// Supabase provides both. The secret keys arrive as a JSON object of named keys.
const url = Deno.env.get('SUPABASE_URL')!
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve(handler({
  allowedOrigins: originsFrom(Deno.env.get('ALLOWED_ORIGINS')),
  userFor: async token => (await admin.auth.getUser(token)).data.user?.id ?? null,
  planFor: async user => {
    const { data, error } = await admin.from('subscriptions').select('plan').eq('user_id', user).maybeSingle()
    if (error) throw new Error(`plan check failed ${error.code}`)
    return data?.plan === 'plus' ? 'plus' : 'free'
  },
  takeUsage: async (user, cap) => {
    const { data, error } = await admin.rpc('take_usage', { p_user: user, p_feature: 'voice', p_cap: cap })
    if (error) throw new Error(`usage check failed ${error.code}`)
    return data === true
  },
  transcribe: groq(Deno.env.get('GROQ_API_KEY')!),
}))
