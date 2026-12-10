// Stands in for the project: answers the app's own requests in the browser.
import { expect, type Page } from '@playwright/test'

export const user = { id: '00000000-0000-4000-8000-00000000000a', email: 'a@example.test' }
export const goodCode = '123456'

const token = () => ['{"alg":"HS256"}', `{"sub":"${user.id}","exp":4102444800}`, 'x']
  .map(part => Buffer.from(part).toString('base64url')).join('.')

const session = () => ({
  access_token: token(), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r',
  user: { ...user, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
})

const headers = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
  'access-control-expose-headers': 'content-range',
}

/** Signs in from Settings, and waits for the first sync. */
export async function signIn(page: Page) {
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(user.email)
  await page.getByRole('button', { name: 'Send code', exact: true }).click()
  await page.getByRole('textbox', { name: 'Code from the email' }).fill(goodCode)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText(`Signed in as ${user.email}`)).toBeVisible()
  await expect(page.getByText('Everything is synced.')).toBeVisible()
}

export async function fakeSupabase(page: Page) {
  const server = {
    /** Set to true and every request fails, as with no connection. */
    down: false,
    calls: [] as { path: string; body: unknown }[],
    /** The account's row. Changes sent to it stick, as on the real server. */
    profile: { day_start_hour: 4, nudge_at: null as string | null, rest_on: null as string | null, timezone: 'Etc/UTC' },
    sent: (path: string) => server.calls.filter(c => c.path === path),
    /** The push addresses filed under the account. */
    devices: [] as string[],
    /** What the transcribe function answers. */
    transcript: { status: 200, json: { text: 'Call the dentist.' } as object },
    /** The clips it was sent. */
    clips: [] as { type: string; size: number }[],
    /** Beta counts received, with the headers they came with. */
    counts: [] as { headers: Record<string, string>; body: { install_id: string; counts: { event: string; n: number }[] } }[],
    /** Rows the account already holds, as another device left them. */
    rows: { tasks: [] as object[], repeats: [] as object[] },
  }
  await page.route('http://supabase.test/**', async route => {
    const request = route.request()
    const method = request.method()
    const { pathname } = new URL(request.url())
    const reply = (status: number, json?: unknown) => route.fulfill({ status, headers, json })
    if (method === 'OPTIONS') return reply(204)
    if (server.down) return route.abort('internetdisconnected')

    if (pathname === '/functions/v1/transcribe') {
      server.clips.push({ type: request.headers()['content-type'], size: request.postDataBuffer()?.length ?? 0 })
      return reply(server.transcript.status, server.transcript.json)
    }

    if (pathname === '/functions/v1/count') {
      server.counts.push({ headers: request.headers(), body: request.postDataJSON() })
      return reply(204)
    }

    const body = request.postDataJSON() as { token?: string; endpoint?: string } | null
    server.calls.push({ path: `${method} ${pathname}`, body })
    if (pathname === '/rest/v1/push_subscriptions') {
      if (method === 'HEAD') {
        return route.fulfill({ status: 200, headers: { ...headers, 'content-range': `*/${server.devices.length}` } })
      }
      if (method === 'POST') server.devices.push(body!.endpoint!)
      const gone = new URL(request.url()).searchParams.get('endpoint')?.replace('eq.', '')
      if (method === 'DELETE') server.devices = server.devices.filter(d => d !== gone)
    }
    if (pathname === '/auth/v1/otp') return reply(200, {})
    if (pathname === '/auth/v1/verify') {
      return body?.token === goodCode
        ? reply(200, session())
        : reply(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }
    if (pathname === '/auth/v1/logout' || pathname === '/functions/v1/delete-account') return reply(204)
    if (pathname === '/rest/v1/profiles' && method === 'PATCH') Object.assign(server.profile, body)
    if (method !== 'GET') return reply(method === 'POST' ? 201 : 204)
    if (pathname === '/rest/v1/profiles') return reply(200, server.profile)
    const table = pathname.replace('/rest/v1/', '')
    // One page holds them all, so a request for the page after it gets nothing.
    if ((table === 'tasks' || table === 'repeats') && !new URL(request.url()).searchParams.has('id')) {
      return reply(200, server.rows[table])
    }
    return reply(200, [])
  })
  return server
}
