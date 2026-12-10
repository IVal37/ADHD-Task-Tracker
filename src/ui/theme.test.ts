import { beforeEach, expect, test, vi } from 'vitest'
import { db } from '../data/db.ts'
import { setLocal } from '../data/local.ts'
import { LOOK_KEY } from './look.ts'
import { restoreLook, setLook, storedLook } from './theme.ts'

const saved = new Map<string, string>()

beforeEach(async () => {
  await db.settings.clear()
  saved.clear()
  vi.stubGlobal('document', { documentElement: { dataset: {} }, querySelectorAll: () => [] })
  vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => saved.set(k, v), getItem: (k: string) => saved.get(k) ?? null })
  return () => vi.unstubAllGlobals()
})

test('the device starts on the system theme at full contrast', async () => {
  expect(await storedLook()).toEqual({ theme: 'system', lower: false })
})

test('a choice is kept, and copied for the next first paint', async () => {
  await setLook({ theme: 'dusk', lower: true })
  expect(await storedLook()).toEqual({ theme: 'dusk', lower: true })
  expect(JSON.parse(saved.get(LOOK_KEY)!)).toEqual({ theme: 'dusk', lower: true })
  expect(await db.outbox.count()).toBe(0)
})

test('on open, the stored choice replaces an old copy', async () => {
  saved.set(LOOK_KEY, JSON.stringify({ theme: 'day', lower: false }))
  await setLocal('theme', 'dusk')
  await restoreLook()
  expect(JSON.parse(saved.get(LOOK_KEY)!)).toEqual({ theme: 'dusk', lower: false })
  expect(document.documentElement.dataset.theme).toBe('dusk')
})
