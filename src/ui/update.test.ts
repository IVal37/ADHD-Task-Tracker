import { expect, test, vi } from 'vitest'
import { update, updateReady, watchForUpdates } from './update.ts'

test('a waiting version is noticed, and Update moves to it with a reload', async () => {
  let need = () => {}
  const reload = vi.fn(async () => {})
  watchForUpdates(options => {
    expect(options.immediate).toBe(true)
    need = options.onNeedRefresh!
    return reload
  })
  expect(updateReady()).toBe(false)
  need()
  expect(updateReady()).toBe(true)
  expect(reload).not.toHaveBeenCalled() // nothing reloads by itself
  await update()
  expect(reload).toHaveBeenCalledWith(true)
})
