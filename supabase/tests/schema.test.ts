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

// The daily nudge. These come last: each one starts by removing everyone.
const C = '00000000-0000-4000-8000-00000000000c', D = '00000000-0000-4000-8000-00000000000d'

type Person = { zone?: string; at?: string; start?: number; rest?: string; devices?: number }

async function people(list: Record<string, Person>) {
  await db.exec('reset role; delete from auth.users')
  for (const [id, { zone = 'America/New_York', at = '09:00', start = 4, rest, devices = 1 }] of Object.entries(list)) {
    await db.exec(`insert into auth.users values ('${id}');
      update profiles set timezone = '${zone}', nudge_at = '${at}', day_start_hour = ${start},
        rest_on = ${rest ? `'${rest}'` : 'null'} where id = '${id}'`)
    for (let n = 0; n < devices; n++) {
      await db.exec(`insert into push_subscriptions (endpoint, user_id, p256dh, auth)
        values ('https://push.test/${id}/${n}', '${id}', 'k', 's')`)
    }
  }
}

/** Who gets a nudge when cron runs at this moment. */
async function claim(at: string) {
  await as('', 'service_role')
  return (await rows(`select user_id from claim_nudges('${at}') order by user_id`)).map(r => r.user_id)
}

test('each person is nudged at their own local time', async () => {
  await people({ [C]: {}, [D]: { zone: 'America/Los_Angeles' } })
  expect(await claim('2026-12-09 13:59Z')).toEqual([])
  expect(await claim('2026-12-09 14:00Z')).toEqual([C]) // 9 am in New York
  expect(await claim('2026-12-09 17:05Z')).toEqual([D]) // 9:05 in Los Angeles
})

test('once a day, even when runs repeat or overlap, and again the next day', async () => {
  await people({ [C]: { devices: 2 } })
  expect(await claim('2026-12-09 14:00Z')).toEqual([C, C]) // one row for each device
  expect(await claim('2026-12-09 14:05Z')).toEqual([])
  expect(await claim('2026-12-09 14:10Z')).toEqual([])
  expect(await claim('2026-12-10 14:02Z')).toEqual([C, C])
  await db.exec('reset role')
  expect(await rows('select last_nudged_on::text as day from profiles')).toEqual([{ day: '2026-12-10' }])
})

test('a run that comes too late sends nothing', async () => {
  await people({ [C]: {} })
  expect(await claim('2026-12-09 14:15Z')).toEqual([])
})

test('a rest day, no device or no nudge time means no nudge', async () => {
  await people({ [C]: { rest: '2026-12-09' }, [D]: { devices: 0 } })
  expect(await claim('2026-12-09 14:00Z')).toEqual([])
  expect(await claim('2026-12-10 14:00Z')).toEqual([C])
  await people({ [C]: {} })
  await db.exec('reset role; update profiles set nudge_at = null')
  expect(await claim('2026-12-09 14:00Z')).toEqual([])
})

test('before the day starts, it is still the day before', async () => {
  await people({ [C]: { at: '01:00', rest: '2026-12-09' } })
  expect(await claim('2026-12-10 06:00Z')).toEqual([]) // 1 am on the 10th is still the 9th, a rest day
  expect(await claim('2026-12-11 06:00Z')).toEqual([C])
})

test('a time just before midnight is caught just after it', async () => {
  await people({ [C]: { at: '23:55', start: 0 } })
  expect(await claim('2026-12-10 05:00Z')).toEqual([C]) // 12:00 am, counted for the 9th
  expect(await claim('2026-12-11 04:55Z')).toEqual([C]) // so the 10th still gets its own
})

test('one unknown time zone does not stop the others', async () => {
  await people({ [C]: {}, [D]: { zone: 'Not/AZone' } })
  expect(await claim('2026-12-09 14:00Z')).toEqual([C])
})

test('a device saves its own address again, but cannot take over one filed under someone else', async () => {
  await people({ [C]: {}, [D]: { devices: 0 } })
  // What the app's upsert does.
  const save = (endpoint: string, key: string) => `insert into push_subscriptions (endpoint, p256dh, auth)
    values ('${endpoint}', '${key}', 's') on conflict (endpoint) do update set p256dh = excluded.p256dh`
  await as(C)
  expect(await changed(save(`https://push.test/${C}/0`, 'new'))).toBe(1)
  await as(D)
  await denied(save(`https://push.test/${C}/0`, 'stolen'))
  expect(await rows('select * from push_subscriptions')).toEqual([])
})

test('only the server can claim nudges or run the call', async () => {
  await people({ [C]: {} })
  for (const role of ['authenticated', 'anon']) {
    await as(C, role)
    await denied('select * from claim_nudges(now())')
    await denied('select call_send_nudges()')
  }
})

test('cron calls the function with the secret from Vault, and only once both are there', async () => {
  // Stand-ins for Vault and pg_net.
  await db.exec(`reset role;
    create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
    create schema net; create table net.calls (url text, headers jsonb);
    create function net.http_post(url text, body jsonb default '{}', headers jsonb default '{}',
      timeout_milliseconds integer default 5000) returns bigint language sql
      as $$ insert into net.calls values (url, headers); select 1::bigint $$;`)
  await db.query('select call_send_nudges()')
  expect(await rows('select * from net.calls')).toEqual([])
  await db.exec(`insert into vault.decrypted_secrets values ('project_url', 'https://p.test'), ('nudge_secret', 's3cret')`)
  await db.query('select call_send_nudges()')
  expect(await rows(`select url, headers ->> 'x-nudge-secret' as secret from net.calls`))
    .toEqual([{ url: 'https://p.test/functions/v1/send-nudges', secret: 's3cret' }])
})

test('beta counts: only the server adds to them, and no one else can read them', async () => {
  const I = '30000000-0000-4000-8000-000000000001'
  for (const role of ['authenticated', 'anon']) {
    await as(role === 'anon' ? '' : A, role)
    await denied('select * from beta_counts')
    await denied(`insert into beta_counts values ('${I}', current_date, 'opened', 1)`)
    await denied(`select add_count('${I}', current_date, 'opened', 1)`)
  }
  await as('', 'service_role')
  const add = async (day: string, event: string, n: number) =>
    (await rows(`select add_count('${I}', ${day}, '${event}', ${n}) as ok`))[0]!.ok
  expect(await add('current_date', 'opened', 2)).toBe(true)
  expect(await add('current_date', 'opened', 3)).toBe(true)
  expect(await add(`current_date - 30`, 'done', 1)).toBe(true)
  expect(await add(`current_date - 31`, 'done', 1)).toBe(false)
  expect(await add(`current_date + 3`, 'done', 1)).toBe(false)
  expect(await add('current_date', 'done', 0)).toBe(false)
  expect(await add('current_date', 'done', 501)).toBe(false)
  await denied(`select add_count('${I}', current_date, 'mood', 1)`)
  expect(await rows(`select event, n from beta_counts where day = current_date order by event`))
    .toEqual([{ event: 'opened', n: 5 }])
})
