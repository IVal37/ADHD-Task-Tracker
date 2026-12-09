import { expect, test } from 'vitest'
import { originsFrom } from '../_shared/cors.ts'
import { handler } from './handler.ts'

const app = 'https://example.github.io'

function setup(deletes = true) {
  const deleted: string[] = []
  const handle = handler({
    allowedOrigins: originsFrom(`${app}/, http://localhost:5173`),
    userFor: async token => (token === 'good' ? 'user-a' : null),
    deleteUser: async id => {
      deleted.push(id)
      return deletes
    },
  })
  const call = (method = 'POST', headers: Record<string, string> = {}, body?: string) =>
    handle(new Request('https://fn.test/delete-account', {
      method, body, headers: { origin: app, authorization: 'Bearer good', ...headers },
    }))
  return { call, deleted }
}

test('deletes the account the token belongs to, whatever the body says', async () => {
  const { call, deleted } = setup()
  const response = await call('POST', {}, JSON.stringify({ user_id: 'user-b' }))
  expect(response.status).toBe(204)
  expect(response.headers.get('access-control-allow-origin')).toBe(app)
  expect(deleted).toEqual(['user-a'])
})

test('without a real session, nothing is deleted', async () => {
  const { call, deleted } = setup()
  expect((await call('POST', { authorization: '' })).status).toBe(401)
  expect((await call('POST', { authorization: 'Bearer sb_publishable_x' })).status).toBe(401)
  expect(deleted).toEqual([])
})

test('a page from anywhere else is turned away', async () => {
  const { call, deleted } = setup()
  const response = await call('POST', { origin: 'https://evil.test' })
  expect(response.status).toBe(403)
  expect(response.headers.get('access-control-allow-origin')).toBeNull()
  expect(deleted).toEqual([])
})

test('only POST does anything, and the preflight is answered', async () => {
  const { call, deleted } = setup()
  expect((await call('OPTIONS')).status).toBe(204)
  expect((await call('GET')).status).toBe(405)
  expect(deleted).toEqual([])
})

test('says so when the server could not delete', async () => {
  expect((await setup(false).call()).status).toBe(500)
})
