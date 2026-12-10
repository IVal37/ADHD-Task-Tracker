// This device's side of the daily nudge. The time is a synced setting that belongs to the account;
// the push subscription belongs to the device.
import { setSetting } from './settings.ts'
import { hasProject, supabase } from './supabase.ts'

const vapid: string | undefined = import.meta.env.VITE_VAPID_PUBLIC_KEY

/** False when the build can't send nudges, or this browser can't take them. */
export const canNudge = () =>
  hasProject && !!vapid && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export const nudgesBlocked = () => Notification.permission === 'denied'

const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null

/** `here`: nudges come to this device. `elsewhere`: only to another. `nowhere`: or it can't be told. */
export async function nudgeReach(): Promise<'here' | 'elsewhere' | 'nowhere'> {
  if (!nudgesBlocked() && await current()) return 'here'
  if (!navigator.onLine) return 'nowhere'
  const { count } = await (await supabase()).from('push_subscriptions').select('endpoint', { count: 'exact', head: true })
  return count ? 'elsewhere' : 'nowhere'
}

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

async function subscribe(): Promise<PushSubscription> {
  const worker = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, no) => setTimeout(() => no(new Error('no service worker')), 5000)),
  ])
  return await worker.pushManager.getSubscription()
    ?? worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(vapid!) })
}

async function save(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON()
  return (await supabase()).from('push_subscriptions')
    .upsert({ endpoint, p256dh: keys!.p256dh, auth: keys!.auth }, { onConflict: 'endpoint' })
}

/**
 * Subscribes this device and sets the time. Call from a tap: the browser only asks then.
 * This one needs the server, so it is the only nudge change that can fail.
 */
export async function turnOn(time: string): Promise<'on' | 'blocked' | 'failed'> {
  if (await Notification.requestPermission() !== 'granted') return 'blocked'
  try {
    let subscription = await subscribe()
    let { error } = await save(subscription)
    if (error) {
      // The address may still be filed under an account that used this device before. Get a new one.
      await subscription.unsubscribe()
      subscription = await subscribe()
      error = (await save(subscription)).error
    }
    if (error) throw new Error(`push subscription not saved ${error.code}`)
    await setSetting('nudge_at', time)
    return 'on'
  } catch (error) {
    console.warn(error instanceof Error ? error.message : 'nudge not turned on')
    return 'failed'
  }
}

/** For signing out. Unsubscribes first, so nothing arrives here even if the server can't be told. */
export async function forgetThisDevice(): Promise<void> {
  if (!canNudge()) return
  const subscription = await current()
  if (!subscription) return
  const { endpoint } = subscription
  await subscription.unsubscribe()
  // A row left behind is removed the first time a push to it bounces.
  if (navigator.onLine) await (await supabase()).from('push_subscriptions').delete().eq('endpoint', endpoint)
}
