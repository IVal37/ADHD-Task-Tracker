import { afterEach, expect, test, vi } from 'vitest'
import { handler, type Device } from './handler.ts'
import { pushWith } from './push.ts'

const device = (name: string): Device => ({ user_id: 'u', endpoint: `https://push.test/${name}`, p256dh: 'k', auth: 'a' })

function setup(devices: Device[] = [], answer: (d: Device) => number = () => 201, secret: string | undefined = 's3cret') {
  const log = { claims: 0, pushed: [] as string[], forgotten: [] as string[] }
  const handle = handler({
    secret,
    claim: async () => { log.claims++; return devices },
    push: async d => { log.pushed.push(d.endpoint); return answer(d) },
    forget: async endpoint => { log.forgotten.push(endpoint) },
  })
  const call = (headers: Record<string, string> = { 'x-nudge-secret': 's3cret' }, method = 'POST') =>
    handle(new Request('https://fn.test/send-nudges', { method, headers }))
  return { call, log }
}

afterEach(() => { vi.restoreAllMocks() })

test('without the secret, nothing is claimed', async () => {
  const { call, log } = setup([device('a')])
  expect((await call({})).status).toBe(401)
  expect((await call({ 'x-nudge-secret': 's3cre' })).status).toBe(401)
  expect((await call({ authorization: 'Bearer s3cret' })).status).toBe(401)
  expect((await call({ 'x-nudge-secret': 's3cret' }, 'GET')).status).toBe(405)
  expect(log.claims).toBe(0)
  expect((await setup([], () => 201, '').call({ 'x-nudge-secret': '' })).status).toBe(401)
})

test('sends one push to each claimed device, drops the dead and keeps the rest', async () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => {})
  const answers: Record<string, number> = { ok: 201, gone: 410, missing: 404, busy: 503 }
  const names = Object.keys(answers)
  const { call, log } = setup([...names.map(device), device('offline')], d => {
    const status = answers[d.endpoint.split('/').pop()!]
    if (!status) throw new Error(`no route to ${d.endpoint}`)
    return status
  })
  const response = await call()
  expect(await response.json()).toEqual({ sent: 1, removed: 2, failed: 2 })
  expect(log.pushed).toHaveLength(5)
  expect(log.forgotten).toEqual(['https://push.test/gone', 'https://push.test/missing'])
  // Counts only: no address, no person.
  expect(said.mock.calls.flat().join()).toBe('nudges: sent 1, removed 2, failed 2')
  expect(response.headers.get('access-control-allow-origin')).toBeNull()
})

test('a large run goes in batches and reaches everyone', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const { call, log } = setup(Array.from({ length: 120 }, (_, n) => device(String(n))))
  expect(await (await call()).json()).toEqual({ sent: 120, removed: 0, failed: 0 })
  expect(new Set(log.pushed).size).toBe(120)
})

test('the push is empty and short-lived, and an error status is an answer', async () => {
  const sendNotification = vi.fn(async () => ({ statusCode: 201 }))
  expect(await pushWith({ sendNotification })(device('a'))).toBe(201)
  expect(sendNotification).toHaveBeenCalledWith(
    { endpoint: 'https://push.test/a', keys: { p256dh: 'k', auth: 'a' } }, null,
    { TTL: 3600, urgency: 'normal', timeout: 10_000 })

  const refuse = (error: Error) => pushWith({ sendNotification: async () => { throw error } })(device('a'))
  expect(await refuse(Object.assign(new Error('gone'), { statusCode: 410 }))).toBe(410)
  await expect(refuse(new Error('network'))).rejects.toThrow('network')
})
