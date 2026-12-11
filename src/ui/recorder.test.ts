import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { canRecord, MAX_MS, record } from './recorder.ts'

let released = 0
let started: { mimeType: string }[] = []

function browser({ types = ['audio/webm;codecs=opus', 'audio/webm'], refuse = '', sound = 'abc' } = {}) {
  class Recorder {
    static isTypeSupported = (t: string) => types.includes(t)
    state = 'inactive'
    ondataavailable: ((e: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    onerror: (() => void) | null = null
    mimeType: string
    constructor(_stream: unknown, options: { mimeType: string }) { this.mimeType = options.mimeType }
    start() { this.state = 'recording'; started.push(this) }
    stop() {
      this.state = 'inactive'
      this.ondataavailable!({ data: new Blob([sound]) })
      this.onstop!()
    }
  }
  vi.stubGlobal('MediaRecorder', Recorder)
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: async () => {
        if (refuse) throw Object.assign(new Error('no'), { name: refuse })
        return { getTracks: () => [{ stop: () => { released++ } }] }
      },
    },
  })
}

beforeEach(() => { released = 0; started = []; vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const clip = async (done: ReturnType<typeof record>['done']) => {
  const result = await done
  return result.kind === 'clip' ? result.clip : null
}

test.each([
  [['audio/webm;codecs=opus', 'audio/webm'], 'audio/webm'],
  [['audio/mp4'], 'audio/mp4'], // Safari
])('records %s as %s', async (types, sent) => {
  browser({ types })
  const { done, stop } = record()
  await vi.advanceTimersByTimeAsync(10)
  stop()
  expect((await clip(done))!.type).toBe(sent)
  expect(released).toBe(1)
})

test('says it is recording only once the mic is open, so no first words are lost', async () => {
  browser()
  const onStart = vi.fn()
  const { done, stop } = record(onStart)
  expect(onStart).not.toHaveBeenCalled() // the browser is still opening the mic
  await vi.advanceTimersByTimeAsync(10)
  expect(onStart).toHaveBeenCalledTimes(1)
  expect(started).toHaveLength(1)
  stop()
  await done

  const cancelled = record(onStart)
  cancelled.cancel()
  await cancelled.done
  expect(onStart).toHaveBeenCalledTimes(1)
})

test('stops by itself after a minute', async () => {
  browser()
  const { done } = record()
  await vi.advanceTimersByTimeAsync(MAX_MS - 1)
  expect(released).toBe(0)
  await vi.advanceTimersByTimeAsync(1)
  expect(await clip(done)).not.toBeNull()
  expect(released).toBe(1)
})

test('cancelling keeps nothing, even while the browser is still asking', async () => {
  browser()
  const during = record()
  await vi.advanceTimersByTimeAsync(10)
  during.cancel()
  expect(await during.done).toEqual({ kind: 'cancelled' })

  const before = record()
  before.cancel()
  expect(await before.done).toEqual({ kind: 'cancelled' })
  expect(started).toHaveLength(1)
  expect(released).toBe(2)
})

test.each([['NotAllowedError', 'blocked'], ['NotFoundError', 'unavailable']])('%s is %s', async (refuse, kind) => {
  browser({ refuse })
  expect(await record().done).toEqual({ kind })
})

test('an empty recording is nothing, and a browser that cannot record says so', async () => {
  browser({ sound: '' })
  const { done, stop } = record()
  await vi.advanceTimersByTimeAsync(10)
  stop()
  expect(await done).toEqual({ kind: 'nothing' })
  expect(canRecord()).toBe(true)
  browser({ types: ['audio/ogg'] })
  expect(canRecord()).toBe(false)
})
