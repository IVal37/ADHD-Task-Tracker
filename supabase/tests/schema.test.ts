import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'

const db = new PGlite()
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
const R = '10000000-0000-4000-8000-000000000001', T1 = '20000000-0000-4000-8000-000000000001'

const as = (user: string, role = 'authenticated') =>
  db.exec(`reset role; select set_config('request.uid', '${user}', false); set role ${role}`)
const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows
const changed = async (sql: string) => (await db.query(sql)).affectedRows
const denied = (sql: string) => expect(db.query(sql), sql).rejects.toThrow()
const occurrence = (id: string, day: string) =>
  `insert into tasks (id, repeat_id, period_start, expires_on, title) values ('${id}', '${R}', '${day}', '${day}', 'Trash')`

beforeAll(async () => {
  // Stand-ins for the parts Supabase provides.
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;`)
  const dir = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`)
})

test('a user manages their own rows, within the rules', async () => {
  await as(A)
  expect(await rows('select * from profiles')).toHaveLength(1)
  expect(await changed(`update profiles set timezone = 'America/New_York', rest_on = '2026-12-06'`)).toBe(1)
  await db.query(`insert into repeats (id, title, freq, weekdays, starts_on) values ('${R}', 'Trash', 'weekly', '{4}', '2026-12-03')`)
  await db.query(occurrence(T1, '2026-12-03'))
  await db.query(occurrence(T1, '2026-12-03') + ' on conflict (id) do nothing')
  await denied(occurrence('20000000-0000-4000-8000-000000000002', '2026-12-03'))
  await denied(`insert into repeats (id, title, freq, starts_on) values (gen_random_uuid(), 'x', 'weekly', '2026-12-03')`)
  await denied(`insert into repeats (id, title, freq, starts_on) values (gen_random_uuid(), 'x', 'monthly', '2026-12-03')`)
})

test('a user cannot grant themselves anything', async () => {
  await as(A)
  await denied(`update subscriptions set plan = 'plus'`)
  await denied(`update profiles set last_nudged_on = current_date`)
  await denied(`delete from usage`)
  await denied(`select take_usage('${A}', 'voice', 999)`)
  await denied(`select * from capture_tokens`)
  await denied(`delete from tasks`)
  await denied(`update usage set used = 0`)
  await denied(`insert into usage (user_id, month, feature) values ('${A}', '2026-12-01', 'voice')`)
  await denied(`insert into subscriptions (user_id, plan) values ('${A}', 'plus')`)
  await denied(`update subscriptions set status = 'active'`)
  await denied(`select purge_deleted_tasks()`)
})

test('another user sees and changes nothing', async () => {
  // One row of A's in every table, so there is something B could have seen.
  await as(A)
  await db.query(`insert into push_subscriptions (endpoint, p256dh, auth) values ('https://push.test/a', 'k', 's')`)
  await as('', 'service_role')
  await db.query(`insert into usage (user_id, month, feature, used) values ('${A}', '2026-12-01', 'steps', 3)`)
  await db.query(`insert into capture_tokens (token_hash, user_id) values ('hash-a', '${A}')`)

  await as(B)
  for (const t of ['tasks', 'repeats', 'usage', 'push_subscriptions']) expect(await rows(`select * from ${t}`)).toHaveLength(0)
  expect(await rows('select id from profiles')).toEqual([{ id: B }])
  expect(await rows('select user_id from subscriptions')).toEqual([{ user_id: B }])
  expect(await changed(`update profiles set timezone = 'x' where id = '${A}'`)).toBe(0)
  expect(await changed(`update repeats set title = 'x' where id = '${R}'`)).toBe(0)
  expect(await changed(`delete from push_subscriptions where user_id = '${A}'`)).toBe(0)
  expect(await changed(`update tasks set title = 'x' where id = '${T1}'`)).toBe(0)
  await denied(`insert into tasks (id, user_id, title) values (gen_random_uuid(), '${A}', 'x')`)
  await denied(occurrence('20000000-0000-4000-8000-000000000003', '2026-12-10'))
  await as('', 'anon')
  await denied('select * from tasks')
})

test('the weekly purge removes only tasks deleted more than 30 days ago', async () => {
  await as(A)
  const ids = ['31', '29', '00'].map(n => `20000000-0000-4000-8000-0000000001${n}`)
  const [old, recent, kept] = ids
  for (const id of ids) await db.query(`insert into tasks (id, title) values ('${id}', 'x')`)
  await db.query(`update tasks set deleted_at = now() - interval '31 days' where id = '${old}'`)
  await db.query(`update tasks set deleted_at = now() - interval '29 days' where id = '${recent}'`)

  await as('', 'service_role')
  await db.query('select purge_deleted_tasks()')
  const left = await rows(`select id from tasks where id in ('${old}', '${recent}', '${kept}') order by id`)
  expect(left.map(r => r.id)).toEqual([kept, recent].sort())
})

test('usage caps hold, and deleting the user removes everything', async () => {
  await as('', 'service_role')
  const take = async () => (await rows(`select take_usage('${A}', 'voice', 2) as ok`))[0].ok
  expect([await take(), await take(), await take()]).toEqual([true, true, false])
  await db.exec(`reset role; delete from auth.users where id = '${A}'`)
  const owned = ['repeats', 'tasks', 'push_subscriptions', 'subscriptions', 'usage', 'capture_tokens']
  for (const t of owned) expect(await rows(`select * from ${t} where user_id = '${A}'`), t).toHaveLength(0)
  expect(await rows(`select * from profiles where id = '${A}'`)).toHaveLength(0)
  expect(await rows('select * from profiles')).toHaveLength(1) // B is untouched
})
