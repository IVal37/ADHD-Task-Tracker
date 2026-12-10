// One push, with nothing in it: the service worker already has the words, so there is nothing to
// encrypt and nothing of the user's passes through the push service.
import type { Device } from './handler.ts'

type WebPush = {
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: null,
    options: object,
  ): Promise<{ statusCode: number }>
}

/** `webpush` is the library, already given the VAPID keys. */
export const pushWith = (webpush: WebPush) => async ({ endpoint, p256dh, auth }: Device): Promise<number> => {
  try {
    // An hour late is no use: tomorrow's will come.
    const sent = await webpush.sendNotification(
      { endpoint, keys: { p256dh, auth } }, null, { TTL: 3600, urgency: 'normal', timeout: 10_000 })
    return sent.statusCode
  } catch (error) {
    const { statusCode } = error as { statusCode?: number }
    if (statusCode) return statusCode
    throw error
  }
}
