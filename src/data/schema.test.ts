import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { db } from './db.ts'
import { repeatRow, taskRow } from './types.ts'

const sql = readFileSync(new URL('../../supabase/migrations/20261206000000_init.sql', import.meta.url), 'utf8')

function columns(table: string): string[] {
  const body = new RegExp(String.raw`create table public\.${table} \(([\s\S]*?)\r?\n\);`).exec(sql)![1]
  return [...body.matchAll(/^ {2}([a-z_]+)/gm)]
    .map(m => m[1])
    .filter(name => !['check', 'unique', 'foreign', 'primary', 'user_id'].includes(name))
    .sort()
}

const now = new Date('2026-12-07T20:00:00Z')

test('local tasks have the same columns as the SQL, minus user_id', () => {
  expect(Object.keys(taskRow({ id: 'a', title: 'x' }, now)).sort()).toEqual(columns('tasks'))
})

test('local repeats have the same columns as the SQL, minus user_id', () => {
  const row = repeatRow({ id: 'a', title: 'x', freq: 'daily', starts_on: '2026-12-07' }, now)
  expect(Object.keys(row).sort()).toEqual(columns('repeats'))
})

test('the database opens with every table in the spec', async () => {
  await db.open()
  expect(db.tables.map(t => t.name).sort()).toEqual(['checkins', 'outbox', 'repeats', 'settings', 'tasks'])
})
