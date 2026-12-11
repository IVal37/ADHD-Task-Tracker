// Ties sync to the signed-in session.
import { liveQuery } from 'dexie'
import { db } from './db.ts'
import { getLocal, setLocal } from './local.ts'
import { forgetThisDevice } from './push.ts'
import { refreshRepeats } from './refresh.ts'
import type { Remote } from './remote.ts'
import { supabaseRemote } from './remoteSupabase.ts'
import { hasProject, isOffline, supabase } from './supabase.ts'
import { adopt, clearDevice, exclusive, flush, pull } from './sync.ts'
import { today } from './today.ts'

export const report = (error: unknown) => console.warn(error instanceof Error ? error.message : 'sync failed')

/** The server for this device's account, or null when there is nothing to sync with right now. */
export async function connect(): Promise<Remote | null> {
  const account = await getLocal('account')
  if (!hasProject || !account || !navigator.onLine) return null
  const client = await supabase()
  const { data, error } = await client.auth.getSession()
  if (error && isOffline(error)) return null
  // Never sync one person's tasks with another's session, or with none.
  const signedIn = data.session?.user.id === account.user_id
  if (await getLocal('needs_sign_in') === signedIn) await setLocal('needs_sign_in', !signedIn)
  return signedIn ? supabaseRemote(client, account.user_id) : null
}

let running: Promise<void> | null = null
let again: Promise<void> | null = null

/**
 * Flush, then pull. A call made while one is running may bring news that one has already read
 * past, such as a change on another device, so one more sync follows it. Calls made meanwhile
 * share that one.
 */
export async function syncNow(): Promise<void> {
  // Signed out, there is nothing to wait for, so don't queue behind another tab either.
  if (!await getLocal('account')) return
  if (running) {
    again ??= running.catch(() => {}).then(() => {
      again = null
      return syncNow()
    })
    return again
  }
  running = exclusive(async () => {
    const remote = await connect()
    if (!remote) return
    await flush(remote)
    await pull(remote)
  }).finally(() => { running = null })
  return running
}

export const flushNow = () => exclusive(async () => {
  const remote = await connect()
  if (remote) await flush(remote)
})

/** Brings in the other devices' changes, then brings repeats up to date. */
export async function syncAndRefresh(): Promise<void> {
  await syncNow()
  await refreshRepeats(await today())
}

/** Sends a moment after each write, so a burst of taps goes together. Returns how to stop. */
export function flushAfterWrites(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const waiting = liveQuery(() => db.outbox.count()).subscribe({
    next: count => {
      clearTimeout(timer)
      if (count) timer = setTimeout(() => { flushNow().catch(report) }, 500)
    },
    error: report,
  })
  return () => {
    clearTimeout(timer)
    waiting.unsubscribe()
  }
}

/** False when the build has no project: there is then nothing to sign in to. */
export const canSync = hasProject

/** What Settings shows about the account. */
export async function accountState() {
  const [account, needsSignIn, waiting] = await Promise.all([
    getLocal('account'), getLocal('needs_sign_in'), db.outbox.count(),
  ])
  return { account, needsSignIn, waiting }
}

/** Emails a code. A new address gets a new account. */
export async function sendCode(email: string): Promise<'sent' | 'wait' | 'unreachable'> {
  const { error } = await (await supabase()).auth.signInWithOtp({ email })
  if (!error) return 'sent'
  report(error)
  return error.status === 429 ? 'wait' : 'unreachable'
}

/**
 * `'new'` is an account that held no tasks or repeats before this device joined it. First run
 * carries on for one; an account with tasks ends it.
 */
export type SignInResult = 'ok' | 'new' | 'wrong' | 'other-account' | 'unreachable'

export async function signInWithCode(email: string, token: string): Promise<SignInResult> {
  const client = await supabase()
  const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' })
  if (error) return isOffline(error) ? 'unreachable' : 'wrong'
  const userId = data.user!.id
  const account = await getLocal('account')
  const leave = () => client.auth.signOut({ scope: 'local' })
  if (account && account.user_id !== userId) {
    await leave()
    return 'other-account'
  }
  let isNew = false
  try {
    if (account) await setLocal('needs_sign_in', false)
    else ({ isNew } = await exclusive(() => adopt(supabaseRemote(client, userId), { user_id: userId, email })))
  } catch (failed) {
    report(failed)
    await leave()
    return 'unreachable'
  }
  syncAndRefresh().catch(report)
  return isNew ? 'new' : 'ok'
}

/** Sends what is waiting, then clears this device. Unless `anyway`, stops if something can't be sent. */
export function signOut(anyway = false): Promise<'done' | 'waiting'> {
  return exclusive(async () => {
    try {
      const remote = await connect()
      if (remote) await flush(remote)
    } catch (error) {
      report(error)
    }
    if (!anyway && await db.outbox.count()) return 'waiting' as const
    // While the session can still say whose subscription it is.
    await forgetThisDevice().catch(report)
    // Local: other devices stay signed in, and it works without a network.
    if (hasProject) await (await supabase()).auth.signOut({ scope: 'local' })
    await clearDevice()
    return 'done' as const
  })
}

/** Needs the server. This device is cleared only once the account is really gone. */
export function deleteAccount(): Promise<'done' | 'unreachable'> {
  return exclusive(async () => {
    const client = await supabase()
    const { error } = await client.functions.invoke('delete-account', { method: 'POST' })
    if (error) {
      report(error)
      return 'unreachable' as const
    }
    await forgetThisDevice().catch(report)
    await client.auth.signOut({ scope: 'local' })
    await clearDevice()
    return 'done' as const
  })
}
