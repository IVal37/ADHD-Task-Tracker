// Cron calls this every 5 minutes. It sends today's nudge to everyone who is due, and logs only
// how many. Kept free of Deno, so it can be tested.

export type Device = { user_id: string; endpoint: string; p256dh: string; auth: string }

export type Deps = {
  /** The secret cron sends. Unset, nobody gets in. */
  secret: string | undefined
  /** Takes whoever is due and marks them nudged, in one step. */
  claim(): Promise<Device[]>
  /** The push service's answer, as a status code. */
  push(device: Device): Promise<number>
  forget(endpoint: string): Promise<void>
}

const BATCH = 50
const hash = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

/** Takes the same time however much of the guess is right. */
async function same(given: string, secret: string) {
  const [a, b] = await Promise.all([hash(given), hash(secret)])
  return a.reduce((differs, byte, i) => differs | (byte ^ b[i]), 0) === 0
}

export const handler = (deps: Deps) => async (request: Request): Promise<Response> => {
  // No CORS headers: a browser has no business here.
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const given = request.headers.get('x-nudge-secret')
  if (!deps.secret || !given || !await same(given, deps.secret)) return new Response(null, { status: 401 })

  const devices = await deps.claim()
  const count = { sent: 0, removed: 0, failed: 0 }
  const send = async (device: Device) => {
    try {
      const status = await deps.push(device)
      // Gone: the app was removed or the subscription replaced.
      if (status === 404 || status === 410) {
        await deps.forget(device.endpoint)
        count.removed++
      } else if (status >= 200 && status < 300) count.sent++
      else count.failed++
    } catch {
      count.failed++
    }
  }
  for (let i = 0; i < devices.length; i += BATCH) await Promise.all(devices.slice(i, i + BATCH).map(send))
  if (devices.length) console.log(`nudges: sent ${count.sent}, removed ${count.removed}, failed ${count.failed}`)
  return Response.json(count)
}
