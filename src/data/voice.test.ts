import { beforeEach, expect, test, vi } from 'vitest'
import { db } from './db.ts'
import { setLocal } from './local.ts'
import { signIn } from './testAccount.ts'
import { canTranscribe, transcribe } from './voice.ts'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('./supabase.ts', () => ({
  hasProject: true, isOffline: () => false, supabase: async () => ({ functions: { invoke } }),
}))

const clip = new Blob(['sound'], { type: 'audio/webm' })
const refused = (status: number, body: object = {}) =>
  ({ data: null, error: Object.assign(new Error('non-2xx'), { context: Response.json(body, { status }) }) })

beforeEach(async () => {
  invoke.mockReset()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await db.delete()
  await db.open()
})

test('sends the clip with the language, and drops the closing full stop', async () => {
  invoke.mockResolvedValue({ data: { text: ' Call mom. ' }, error: null })
  expect(await transcribe(clip, 'en-US')).toEqual({ kind: 'text', text: 'Call mom' })
  expect(invoke).toHaveBeenCalledWith('transcribe?lang=en', { body: clip, timeout: 30_000 })
  invoke.mockResolvedValue({ data: { text: 'Wait...' }, error: null })
  expect(await transcribe(clip, 'en-US')).toEqual({ kind: 'text', text: 'Wait...' })
})

test.each([
  ['no words', { data: { text: '' }, error: null }, 'nothing'],
  ['the monthly cap', refused(429, { reason: 'cap' }), 'cap'],
  ['a busy platform', refused(429, { message: 'slow down' }), 'unreachable'],
  ['a failing provider', refused(502), 'unreachable'],
  ['no network', { data: null, error: new Error('Failed to send') }, 'unreachable'],
])('%s', async (_name, answer, kind) => {
  invoke.mockResolvedValue(answer)
  expect(await transcribe(clip, 'en-US')).toEqual({ kind })
})

test('needs a live session', async () => {
  expect(await canTranscribe()).toBe(false)
  await signIn()
  expect(await canTranscribe()).toBe(true)
  await setLocal('needs_sign_in', true)
  expect(await canTranscribe()).toBe(false)
})
