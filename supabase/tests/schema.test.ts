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
})

test('another user sees and changes nothing', async () => {
  await as(B)
  expect(await rows('select * from tasks')).toHaveLength(0)
  expect(await changed(`update tasks set title = 'x' where id = '${T1}'`)).toBe(0)
  await denied(`insert into tasks (id, user_id, title) values (gen_random_uuid(), '${A}', 'x')`)
  await denied(occurrence('20000000-0000-4000-8000-000000000003', '2026-12-10'))
  await as('', 'anon')
  await denied('select * from tasks')
})

test('usage caps hold, and deleting the user removes everything', async () => {
  await as('', 'service_role')
  const take = async () => (await rows(`select take_usage('${A}', 'voice', 2) as ok`))[0].ok
  expect([await take(), await take(), await take()]).toEqual([true, true, false])
  await db.exec(`reset role; delete from auth.users where id = '${A}'`)
  for (const t of ['tasks', 'repeats', 'usage']) expect(await rows(`select * from ${t}`)).toHaveLength(0)
})
