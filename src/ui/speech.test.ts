import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { listen, START_MS, type Recognizer, type RecognizerClass } from './speech.ts'

let r: Recognizer
const Fake = class {
  lang = ''; interimResults = true; continuous = true
  onstart = null; onresult = null; onerror = null; onend = null
  start = vi.fn(); stop = vi.fn(); abort = vi.fn()
  constructor() { r = this as Recognizer }
} as unknown as RecognizerClass

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

test('words come back as text', async () => {
  const { done } = listen(Fake, 'en-US')
  r.onstart!()
  r.onresult!({ results: [[{ transcript: ' call mom ' }]] })
  r.onend!()
  expect(await done).toEqual({ kind: 'text', text: 'call mom' })
})

test('says it is listening only once the browser has really started', async () => {
  const onStart = vi.fn()
  const { done } = listen(Fake, 'en-US', START_MS, onStart)
  await vi.advanceTimersByTimeAsync(START_MS - 1)
  expect(onStart).not.toHaveBeenCalled()
  r.onstart!()
  expect(onStart).toHaveBeenCalledTimes(1)
  r.onend!()
  await done
})

test('no start event within 2 seconds means this device cannot', async () => {
  const { done } = listen(Fake, 'en-US')
  await vi.advanceTimersByTimeAsync(START_MS)
  expect(await done).toEqual({ kind: 'unavailable' })
  expect(r.abort).toHaveBeenCalled()
})

test('once started, silence of any length is not a device failure', async () => {
  const { done } = listen(Fake, 'en-US')
  r.onstart!()
  await vi.advanceTimersByTimeAsync(START_MS * 10)
  r.onend!()
  expect(await done).toEqual({ kind: 'nothing' })
})

test.each([
  ['no-speech', 'nothing'], ['not-allowed', 'blocked'], ['service-not-allowed', 'unavailable'],
  ['audio-capture', 'unavailable'], ['language-not-supported', 'unavailable'], ['network', 'no-network'],
  ['aborted', 'cancelled'], ['something-new', 'nothing'],
])('error %s is %s', async (error, kind) => {
  const { done } = listen(Fake, 'en-US')
  r.onerror!({ error })
  expect(await done).toEqual({ kind })
})

test('a recognizer that throws is unavailable', async () => {
  const Broken = class { constructor() { throw new Error('no') } } as unknown as RecognizerClass
  expect(await listen(Broken, 'en-US').done).toEqual({ kind: 'unavailable' })
})
