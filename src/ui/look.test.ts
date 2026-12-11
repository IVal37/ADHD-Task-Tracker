import { afterEach, expect, test, vi } from 'vitest'
import { LOOK_KEY, lookScript, type Look } from './look.ts'

/** Just enough of a page for the inline script: <html> and the two theme-color tags. */
function page(stored: Look | null | string) {
  const root = { dataset: {} as Record<string, string> }
  const metas = [{ dataset: { scheme: 'light' }, media: '' }, { dataset: { scheme: 'dark' }, media: '' }]
  vi.stubGlobal('document', { documentElement: root, querySelectorAll: () => metas })
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === LOOK_KEY && stored !== null ? (typeof stored === 'string' ? stored : JSON.stringify(stored)) : null),
  })
  // Runs as index.html would: on its own, with nothing from this module in scope.
  new Function(lookScript())()
  return { root: root.dataset, media: metas.map(m => m.media) }
}

afterEach(() => vi.unstubAllGlobals())

test('a chosen theme wins over the system, and only its own colour shows', () => {
  expect(page({ theme: 'dusk', lower: false })).toEqual({ root: { theme: 'dusk' }, media: ['not all', 'all'] })
  expect(page({ theme: 'day', lower: true })).toEqual({ root: { theme: 'day', contrast: 'lower' }, media: ['all', 'not all'] })
})

test('system follows the device', () => {
  expect(page({ theme: 'system', lower: false })).toEqual({
    root: {}, media: ['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)'],
  })
})

test('nothing stored, or something broken, leaves the page as it is', () => {
  expect(page(null)).toEqual({ root: {}, media: ['', ''] })
  expect(page('{not json')).toEqual({ root: {}, media: ['', ''] })
})
