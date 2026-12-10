import { expect, test } from 'vitest'
import { originsFrom } from '../_shared/cors.ts'
import { EVENTS, handler, MOST } from './handler.ts'

const app = 'https://example.github.io'
const install = '30000000-0000-4000-8000-000000000001'

function setup(add: (day: string) => boolean | Promise<boolean> = () => true) {
  const added: unknown[][] = []
  const logged: unknown[][] = []
  const handle = handler({
    allowedOrigins: originsFrom(app),
    add: async (...row) => {
      const ok = await add(row[1])
      if (ok) added.push(row)
      return ok
    },
    log: (...line) => logged.push(line),
  })
  const call = (body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
    handle(new Request('https://fn.test/count', {
      method, body: method === 'POST' ? JSON.stringify(body) : undefined, headers: { origin: app, ...headers },
    }))
  return { call, added, logged }
}

const one = { install_id: install, counts: [{ day: '2026-12-10', event: 'opened', n: 2 }] }

test('adds each total, and logs only how many', async () => {
  const { call, added, logged } = setup()
  const body = { install_id: install, counts: [...one.counts, { day: '2026-12-10', event: 'done', n: 1 }] }
  const response = await call(body)
  expect(response.status).toBe(204)
  expect(response.headers.get('access-control-allow-origin')).toBe(app)
  expect(added).toEqual([[install, '2026-12-10', 'opened', 2], [install, '2026-12-10', 'done', 1]])
  expect(logged).toEqual([[2]])
})

test('a user token changes nothing: the count is never tied to a person', async () => {
  const { call, added } = setup()
  expect((await call(one, { authorization: 'Bearer someone' })).status).toBe(204)
  expect(added).toEqual([[install, '2026-12-10', 'opened', 2]])
})

test('anything but the six events, a real day and a sensible number is refused whole', async () => {
  const { call, added } = setup()
  const bad = [
    { ...one, install_id: 'me@example.com' },
    { install_id: install },
    { install_id: install, counts: [] },
    { install_id: install, counts: [{ day: '2026-12-10', event: 'mood', n: 1 }] },
    { install_id: install, counts: [{ day: 'today', event: 'opened', n: 1 }] },
    { install_id: install, counts: [{ day: '2026-12-10', event: 'opened', n: 0 }] },
    { install_id: install, counts: [{ day: '2026-12-10', event: 'opened', n: 501 }] },
    { install_id: install, counts: [{ day: '2026-12-10', event: 'opened', n: 1.5 }] },
    { install_id: install, counts: Array.from({ length: MOST + 1 }, () => one.counts[0]) },
    'not json at all',
  ]
  for (const body of bad) expect((await call(body)).status, JSON.stringify(body).slice(0, 60)).toBe(400)
  expect(added).toEqual([])
  expect(EVENTS).toHaveLength(6)
})

test('a day the database refuses is dropped, and the rest still count', async () => {
  const { call, added, logged } = setup(day => day !== '2026-10-01')
  const body = { install_id: install, counts: [{ day: '2026-10-01', event: 'opened', n: 1 }, ...one.counts] }
  expect((await call(body)).status).toBe(204)
  expect(added).toHaveLength(1)
  expect(logged).toEqual([[1]])
})

test('when the database is out of reach, the phone is told to try again', async () => {
  const { call } = setup(() => Promise.reject(new Error('down')))
  expect((await call(one)).status).toBe(503)
})

test('a page from anywhere else is turned away, and only POST is taken', async () => {
  const { call, added } = setup()
  expect((await call(one, { origin: 'https://evil.test' })).status).toBe(403)
  expect((await call(undefined, {}, 'OPTIONS')).status).toBe(204)
  expect((await call(undefined, {}, 'GET')).status).toBe(405)
  expect(added).toEqual([])
})
