// Stands in for the project: answers the app's own requests in the browser.
import type { Page } from '@playwright/test'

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
}

export async function fakeSupabase(page: Page) {
  const server = {
    /** Set to true and every request fails, as with no connection. */
    down: false,
    calls: [] as { path: string; body: unknown }[],
    /** The account's row. Changes sent to it stick, as on the real server. */
    profile: { day_start_hour: 4, nudge_at: null as string | null, rest_on: null as string | null, timezone: 'Etc/UTC' },
    sent: (path: string) => server.calls.filter(c => c.path === path),
  }
  await page.route('http://supabase.test/**', async route => {
    const request = route.request()
    const method = request.method()
    const { pathname } = new URL(request.url())
    const reply = (status: number, json?: unknown) => route.fulfill({ status, headers, json })
    if (method === 'OPTIONS') return reply(204)
    if (server.down) return route.abort('internetdisconnected')

    const body = request.postDataJSON() as { token?: string } | null
    server.calls.push({ path: `${method} ${pathname}`, body })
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
    return reply(200, [])
  })
  return server
}
