// Two devices syncing through the real migrations: row security, triggers and conflicts included.
import 'fake-indexeddb/auto'
import { PGlite } from '@electric-sql/pglite'
import { IDBFactory } from 'fake-indexeddb'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Remote, RemoteRow, RemoteTable } from '../../src/data/remote.ts'
import type { RemoteProfile } from '../../src/data/remote.ts'

const A = { user_id: '00000000-0000-4000-8000-00000000000a', email: 'a@example.test' }
const day = '2026-12-09'

let server: PGlite
let sent: unknown[] = []

beforeEach(async () => {
  server = new PGlite()
  sent = []
  await server.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;`)
  const dir = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) await server.exec(readFileSync(new URL(f, dir), 'utf8'))
  await server.exec(`insert into auth.users values ('${A.user_id}')`)
})

/** What PostgREST would do for this user, written as SQL. */
function pgliteRemote(Rejected: new (code: string) => Error): Remote {
  const query = async <T>(sql: string, params: unknown[] = []) => {
    await server.exec(`reset role; select set_config('request.uid', '${A.user_id}', false); set role authenticated`)
    try {
      return (await server.query<T>(sql, params)).rows
    } catch (error) {
      const code = (error as { code?: string }).code ?? ''
      throw /^2[23]/.test(code) ? new Rejected(code) : error
    }
  }
  const update = async (table: string, id: string, patch: object, extra = '') => {
    sent.push(patch)
    const set = Object.keys(patch).map(k => `${k} = r.${k}`).join(', ')
    await query(`update ${table} t set ${set} from json_populate_record(null::public.${table}, $1) r
      where t.id = $2 ${extra}`, [JSON.stringify(patch), id])
  }
  return {
    async insert(table, rows) {
      sent.push(...rows)
      const columns = Object.keys(rows[0]).join(', ')
      await query(`insert into ${table} (${columns}) select ${columns}
        from json_populate_recordset(null::public.${table}, $1) on conflict (id) do nothing`, [JSON.stringify(rows)])
    },
    update: (table, id, patch, ifOpen) => update(table, id, patch, ifOpen ? `and t.status = 'open'` : ''),
    updateProfile: patch => update('profiles', A.user_id, patch),
    async rows(table: RemoteTable, since: string | null) {
      const found = await query<{ row: RemoteRow }>(
        `select row_to_json(t) as row from ${table} t where $1::timestamptz is null or updated_at > $1 order by id`, [since])
      return found.map(f => f.row)
    },
    async profile() {
      const [{ row }] = await query<{ row: RemoteProfile }>(
        'select row_to_json(p) as row from (select day_start_hour, nudge_at, rest_on, timezone from profiles) p')
      return row
    },
  }
}

/** A separate phone: its own database and its own copy of the app's modules. */
async function device() {
  globalThis.indexedDB = new IDBFactory()
  vi.resetModules()
  const { db } = await import('../../src/data/db.ts')
  const { Rejected } = await import('../../src/data/remote.ts')
  const sync = await import('../../src/data/sync.ts')
  const tasks = await import('../../src/data/tasks.ts')
  const { refreshRepeats } = await import('../../src/data/refresh.ts')
  const settings = await import('../../src/data/settings.ts')
  const { setDayStart } = await import('../../src/data/today.ts')
  const { saveCheckin } = await import('../../src/data/checkins.ts')
  const { anchoredRule } = await import('../../src/lib/capture.ts')
  await db.open()
  const remote = pgliteRemote(Rejected)
  return {
    db, ...tasks, ...settings, setDayStart, saveCheckin, anchoredRule,
    refresh: (today = day) => refreshRepeats(today),
    signIn: async () => {
      const { isNew } = await sync.adopt(remote, A)
      await sync.flush(remote)
      await sync.pull(remote)
      return isNew
    },
    sync: async () => {
      await sync.flush(remote)
      await sync.pull(remote)
    },
    add: async (title: string) => (await tasks.addTask(title, day))!.taskId!,
    all: async () => ({
      tasks: await db.tasks.orderBy('id').toArray(),
      repeats: await db.repeats.orderBy('id').toArray(),
    }),
  }
}

const serverRows = async (sql: string) => {
  await server.exec('reset role')
  return (await server.query<Record<string, unknown>>(sql)).rows
}

async function pair() {
  const phone = await device()
  const id = await phone.add('email landlord')
  const other = await phone.add('return shoes')
  await phone.add('take meds every day')
  await phone.signIn()
  const laptop = await device()
  await laptop.signIn()
  return { phone, laptop, id, other }
}

test('two devices that both edit offline end up the same', async () => {
  const { phone, laptop, id, other } = await pair()
  expect(await laptop.all()).toEqual(await phone.all())

  await phone.editTask(id, { first_step: 'find the lease' })
  await phone.completeTask(other)
  await laptop.editTask(id, { minutes: 20 })
  await laptop.add('water plants')
  expect((await laptop.db.tasks.get(id))!.first_step).toBeNull() // really two devices

  await phone.sync()
  await laptop.sync()
  await phone.sync()

  const merged = await phone.all()
  expect(await laptop.all()).toEqual(merged)
  expect(merged.tasks.find(t => t.id === id)).toMatchObject({ first_step: 'find the lease', minutes: 20 })
  expect(merged.tasks.find(t => t.id === other)).toMatchObject({ status: 'done' })
  expect(merged.tasks.map(t => t.title).sort()).toEqual(['email landlord', 'return shoes', 'take meds', 'water plants'])
  expect(await phone.db.outbox.count()).toBe(0)
})

test('for the same field, the last change to reach the server wins', async () => {
  const { phone, laptop, id } = await pair()
  await laptop.editTask(id, { minutes: 60 })
  await phone.editTask(id, { minutes: 5 }) // made later, but sent first
  await phone.sync()
  await laptop.sync()
  await phone.sync()
  expect((await phone.db.tasks.get(id))!.minutes).toBe(60)
  expect((await laptop.db.tasks.get(id))!.minutes).toBe(60)
})

test('a phone that was offline cannot lapse what was finished elsewhere', async () => {
  const { phone, laptop } = await pair()
  const meds = (await phone.db.tasks.toArray()).find(t => t.title === 'take meds')!
  await phone.completeTask(meds.id)
  await phone.sync()
  await laptop.refresh('2026-12-10') // still thinks yesterday's was never done
  expect((await laptop.db.tasks.get(meds.id))!.status).toBe('lapsed')

  await laptop.sync()
  await phone.sync()
  expect((await laptop.db.tasks.get(meds.id))!.status).toBe('done')
  expect((await phone.db.tasks.get(meds.id))!.status).toBe('done')
})

test('both devices making the next copy of a repeat make one row', async () => {
  const { phone, laptop } = await pair()
  await phone.refresh('2026-12-10')
  await laptop.refresh('2026-12-10')
  await phone.sync()
  await laptop.sync()
  await phone.sync()
  expect(await serverRows(`select 1 from tasks where period_start = '2026-12-10'`)).toHaveLength(1)
  expect(await laptop.all()).toEqual(await phone.all())
})

test('a new account takes the first device as it is, and keeps it when a second signs in', async () => {
  const phone = await device()
  await phone.setDayStart(6)
  await phone.add('call mom')
  await phone.signIn()
  const [profile] = await serverRows('select day_start_hour, timezone from profiles')
  expect(profile).toEqual({ day_start_hour: 6, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })

  const laptop = await device()
  await laptop.add('typed before signing in')
  await laptop.signIn()
  expect(await serverRows('select day_start_hour from profiles')).toEqual([{ day_start_hour: 6 }])
  expect(await laptop.getSetting('day_start_hour')).toBe(6)
  await phone.sync()
  expect((await phone.all()).tasks.map(t => t.title).sort()).toEqual(['call mom', 'typed before signing in'])
})

test('someone returning on a new phone signs in before first run adds starters, so nothing doubles', async () => {
  const phone = await device()
  // First run on the first phone: one thought, and a starter repeat.
  await phone.add('call mom')
  await phone.createRepeat({ ...phone.anchoredRule('daily', day), title: 'Take meds' }, day)
  expect(await phone.signIn()).toBe(true)

  // The new phone signs in from the first question, before the starters step.
  const laptop = await device()
  expect(await laptop.signIn()).toBe(false)
  await laptop.refresh()
  await phone.sync()

  expect((await laptop.all()).repeats.map(r => r.title)).toEqual(['Take meds'])
  expect(await laptop.all()).toEqual(await phone.all())
  expect(await serverRows('select title from repeats')).toEqual([{ title: 'Take meds' }])
})

test('a row the server refuses does not hold up the rest', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { phone, laptop, id } = await pair()
  await phone.db.outbox.add({ table: 'tasks', row_id: id, op: 'update', patch: { minutes: 9999 } })
  await phone.add('after the bad one')
  await phone.sync()
  await laptop.sync()
  expect((await laptop.all()).tasks.map(t => t.title)).toContain('after the bad one')
  expect(await phone.db.outbox.count()).toBe(0)
  expect(warn).toHaveBeenCalledOnce()
  warn.mockRestore()
})

const zonesSent = () => sent.filter(patch => 'timezone' in (patch as object)).length
const zoneOnServer = async () => (await serverRows('select timezone from profiles'))[0].timezone

test('after travel, the next sync sends the new time zone, once', async () => {
  vi.stubEnv('TZ', 'America/Los_Angeles')
  const phone = await device()
  await phone.signIn()
  await phone.sync()
  const before = zonesSent()

  vi.stubEnv('TZ', 'Europe/London')
  await phone.sync()
  expect(await zoneOnServer()).toBe('Europe/London')
  await phone.sync()
  expect(zonesSent()).toBe(before + 1)
  vi.unstubAllEnvs()
})

test('with two devices in different zones, the one that synced last wins', async () => {
  vi.stubEnv('TZ', 'America/Los_Angeles')
  const phone = await device()
  await phone.signIn()
  vi.stubEnv('TZ', 'Asia/Tokyo')
  const laptop = await device()
  await laptop.signIn()
  await laptop.sync()
  expect(await zoneOnServer()).toBe('Asia/Tokyo')
  vi.stubEnv('TZ', 'America/Los_Angeles')
  await phone.sync()
  expect(await zoneOnServer()).toBe('America/Los_Angeles')
  vi.unstubAllEnvs()
})

test('no check-in answer is ever sent', async () => {
  const phone = await device()
  await phone.signIn()
  await phone.saveCheckin({ energy: 1, mood: 'low', minutes: 5 }, day)
  const id = await phone.add('dishes')
  await phone.completeTask(id)
  await phone.sync()
  const words = JSON.stringify(sent)
  expect(sent.length).toBeGreaterThan(0)
  expect(words).not.toMatch(/energy|mood|avoid/)
})

test('deleting the account leaves no rows behind', async () => {
  await pair()
  await server.exec(`reset role; delete from auth.users where id = '${A.user_id}'`) // what delete-account does
  for (const table of ['profiles', 'repeats', 'tasks', 'push_subscriptions', 'subscriptions', 'usage', 'capture_tokens']) {
    expect(await serverRows(`select 1 from ${table}`), table).toHaveLength(0)
  }
})
