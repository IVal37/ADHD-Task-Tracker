import { beforeEach, expect, test, vi } from 'vitest'
import { db } from './db.ts'
import { syncNow } from './session.ts'
import { pull } from './sync.ts'
import { signIn, testAccount } from './testAccount.ts'

// A signed-in project whose pulls finish only when the test says so.
const pulls: (() => void)[] = []
vi.mock('./supabase.ts', async original => ({
  ...await original<typeof import('./supabase.ts')>(),
  hasProject: true,
  supabase: async () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: testAccount.user_id } } }, error: null }) },
  }),
}))
vi.mock('./remoteSupabase.ts', () => ({ supabaseRemote: () => ({}) }))
vi.mock('./sync.ts', async original => ({
  ...await original<typeof import('./sync.ts')>(),
  flush: async () => {},
  pull: vi.fn(() => new Promise<void>(done => { pulls.push(done) })),
}))

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true })
  pulls.length = 0
  vi.mocked(pull).mockClear()
  await db.delete()
  await db.open()
  await signIn()
})

test('a sync asked for while one is running runs once more after it, not alongside it', async () => {
  const first = syncNow()
  await vi.waitFor(() => expect(pulls).toHaveLength(1))
  // The app came back while the first was reading: what changed since may be past where it read.
  const second = syncNow()
  const third = syncNow()
  await new Promise(done => setTimeout(done, 20))
  expect(pulls).toHaveLength(1)

  pulls[0]()
  await first
  await vi.waitFor(() => expect(pulls).toHaveLength(2))
  pulls[1]()
  await Promise.all([second, third])
  expect(pull).toHaveBeenCalledTimes(2)
})

test('with nothing running, each call is its own sync', async () => {
  const first = syncNow()
  await vi.waitFor(() => expect(pulls).toHaveLength(1))
  pulls[0]()
  await first
  const second = syncNow()
  await vi.waitFor(() => expect(pulls).toHaveLength(2))
  pulls[1]()
  await second
  expect(pull).toHaveBeenCalledTimes(2)
})
