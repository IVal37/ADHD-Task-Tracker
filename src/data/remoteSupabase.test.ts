// What actually goes over the wire, with the network replaced.
import { createClient } from '@supabase/supabase-js'
import { expect, test } from 'vitest'
import { Rejected } from './remote.ts'
import { supabaseRemote } from './remoteSupabase.ts'

type Call = { method: string; url: URL; prefer: string; body: unknown }

function setup(reply: (call: Call) => Response = () => new Response('[]', { status: 200 })) {
  const calls: Call[] = []
  const fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = {
      method: init.method ?? 'GET',
      url: new URL(String(input)),
      prefer: new Headers(init.headers).get('prefer') ?? '',
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    }
    calls.push(call)
    return reply(call)
  }
  const client = createClient('http://supabase.test', 'sb_publishable_test', {
    global: { fetch }, auth: { persistSession: false, autoRefreshToken: false },
  })
  return { remote: supabaseRemote(client, 'user-a'), calls }
}

const fail = (status: number, code: string) => () => new Response(JSON.stringify({ code, message: 'secret words' }), { status })

test('an insert ignores ids that are already there', async () => {
  const { remote, calls } = setup()
  await remote.insert('tasks', [{ id: '1', title: 'a' }])
  expect(calls[0].method).toBe('POST')
  expect(calls[0].url.pathname).toBe('/rest/v1/tasks')
  expect(calls[0].url.searchParams.get('on_conflict')).toBe('id')
  expect(calls[0].prefer).toContain('resolution=ignore-duplicates')
})

test('an update sends only the patch, and a lapse only to an open row', async () => {
  const { remote, calls } = setup()
  await remote.update('tasks', '1', { title: 'b' }, false)
  await remote.update('tasks', '1', { status: 'lapsed' }, true)
  expect(calls[0]).toMatchObject({ method: 'PATCH', body: { title: 'b' } })
  expect(calls[0].url.searchParams.get('id')).toBe('eq.1')
  expect(calls[0].url.searchParams.get('status')).toBeNull()
  expect(calls[1].url.searchParams.get('status')).toBe('eq.open')
})

test('a profile change goes to the signed-in row', async () => {
  const { remote, calls } = setup()
  await remote.updateProfile({ rest_on: '2026-12-07' })
  expect(calls[0].url.pathname).toBe('/rest/v1/profiles')
  expect(calls[0].url.searchParams.get('id')).toBe('eq.user-a')
})

test('a long pull is read in pages by id, until a short one', async () => {
  const rows = Array.from({ length: 700 }, (_, n) => ({ id: String(n).padStart(4, '0'), updated_at: 'x' }))
  const { remote, calls } = setup(({ url }) => {
    const after = url.searchParams.getAll('id').find(v => v.startsWith('gt.'))?.slice(3) ?? ''
    return new Response(JSON.stringify(rows.filter(r => r.id > after).slice(0, 500)), { status: 200 })
  })
  expect(await remote.rows('tasks', '2026-12-07T00:00:00Z')).toHaveLength(700)
  expect(calls).toHaveLength(2)
  expect(calls[0].url.searchParams.get('updated_at')).toBe('gt.2026-12-07T00:00:00Z')
})

test('only bad data and broken constraints are final, and no message is passed on', async () => {
  await expect(setup(fail(400, '23514')).remote.insert('tasks', [])).rejects.toBeInstanceOf(Rejected)
  await expect(setup(fail(400, '22007')).remote.insert('tasks', [])).rejects.toBeInstanceOf(Rejected)
  for (const [status, code] of [[401, '42501'], [500, 'XX000'], [400, 'PGRST204']] as const) {
    const error = await setup(fail(status, code)).remote.insert('tasks', []).then(() => null, (e: Error) => e)
    expect(error).not.toBeInstanceOf(Rejected)
    expect(error!.message).not.toContain('secret')
  }
})
