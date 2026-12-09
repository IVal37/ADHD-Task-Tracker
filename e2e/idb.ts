import { expect, type Page } from '@playwright/test'

export type Row = Record<string, unknown> & { id: string; title: string; status: string; period_start: string }
type Store = 'tasks' | 'repeats' | 'settings'

/** Reads or writes the app's own database, once the app has created it. */
export function idb(page: Page, store: Store, put?: object | object[]): Promise<Row[]> {
  return page.evaluate(async ({ store, put }) => {
    const open = indexedDB.open('sidedoor')
    const db = await new Promise<IDBDatabase>((ok, no) => {
      open.onsuccess = () => ok(open.result)
      open.onerror = () => no(open.error)
    })
    const tx = db.transaction(store, put ? 'readwrite' : 'readonly')
    for (const row of put ? [put].flat() : []) tx.objectStore(store).put(row)
    const all = tx.objectStore(store).getAll()
    await new Promise<void>((ok, no) => {
      tx.oncomplete = () => ok()
      tx.onerror = () => no(tx.error)
    })
    db.close()
    return all.result
  }, { store, put })
}

export const databaseReady = (page: Page) =>
  expect.poll(() => page.evaluate(async () =>
    (await indexedDB.databases()).some(d => d.name === 'sidedoor' && d.version))).toBe(true)

const at = '2026-12-01T17:00:00Z'
const id = (kind: number, n: number) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const task = (n: number, o: object = {}) => ({
  id: id(2, n), title: `task ${n}`, status: 'open', repeat_id: null, period_start: null, expires_on: null,
  first_step: null, due_on: null, hidden_until: null, effort: null, minutes: null, hands_on: null,
  important: false, skips: 0, done_at: null, created_at: at, updated_at: at, deleted_at: null, ...o,
})

export const repeat = (n: number, o: object = {}) => ({
  id: id(1, n), title: `repeat ${n}`, freq: 'daily', weekdays: [] as number[], month_day: null, interval_days: null,
  starts_on: '2026-12-07', paused: false, effort: null, minutes: null, hands_on: null, important: false,
  first_step: null, created_at: at, updated_at: at, deleted_at: null, ...o,
})

/** Opens the app past first run, writes rows, and reloads so it reads them. */
export async function seed(page: Page, hash: string, rows: { tasks?: object[]; repeats?: object[] }) {
  await page.goto(hash)
  await databaseReady(page)
  await idb(page, 'settings', { key: 'first_run', value: 'done' })
  if (rows.repeats) await idb(page, 'repeats', rows.repeats)
  if (rows.tasks) await idb(page, 'tasks', rows.tasks)
  await page.reload()
}

/** Opens the app as someone who has used it before. */
export const open = (page: Page, hash: string) => seed(page, hash, {})
