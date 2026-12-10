import { afterEach, expect, test, vi } from 'vitest'
import { originsFrom } from '../_shared/cors.ts'
import { CAPS, handler, MAX_BYTES } from './handler.ts'
import { groq } from './speech.ts'

const app = 'https://example.github.io'
const spoken = 'call the dentist'

type Options = { plan?: 'free' | 'plus'; used?: number; heard?: () => Promise<string> }

function setup({ plan = 'free', used = 0, heard = async () => spoken }: Options = {}) {
  const taken: [string, number][] = []
  const clips: { type: string; size: number; language: string }[] = []
  const handle = handler({
    allowedOrigins: originsFrom(app),
    userFor: async token => (token === 'good' ? 'user-a' : null),
    planFor: async () => plan,
    takeUsage: async (user, cap) => {
      if (used >= cap) return false
      taken.push([user, cap])
      return true
    },
    transcribe: async (audio, language) => {
      clips.push({ type: audio.type, size: audio.size, language })
      return heard()
    },
  })
  type Call = { method?: string; headers?: Record<string, string>; body?: BodyInit | null; query?: string }
  const call = ({ method = 'POST', headers = {}, body = 'sound', query = '' }: Call = {}) =>
    handle(new Request(`https://fn.test/transcribe${query}`, {
      method, body: method === 'POST' ? body : undefined,
      headers: { origin: app, authorization: 'Bearer good', 'content-type': 'audio/webm;codecs=opus', ...headers },
    }))
  return { call, taken, clips }
}

afterEach(() => { vi.restoreAllMocks() })

test('a clip comes back as text, counted against whoever the token belongs to', async () => {
  const { call, taken, clips } = setup()
  const response = await call({ query: '?lang=es&user=user-b' })
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ text: spoken })
  expect(response.headers.get('access-control-allow-origin')).toBe(app)
  expect(taken).toEqual([['user-a', CAPS.free]])
  expect(clips).toEqual([{ type: 'audio/webm', size: 5, language: 'es' }])
})

test('WebM and MP4 are accepted, anything else is not counted', async () => {
  const { call, taken, clips } = setup()
  expect((await call({ headers: { 'content-type': 'audio/mp4' } })).status).toBe(200)
  expect(clips[0]).toMatchObject({ type: 'audio/mp4', language: 'en' })
  expect((await call({ headers: { 'content-type': 'audio/wav' } })).status).toBe(415)
  expect((await call({ body: '' })).status).toBe(400)
  expect(taken).toHaveLength(1)
})

test('over 2 MB is refused, whatever length it claims', async () => {
  const { call, taken, clips } = setup()
  const big = new Uint8Array(MAX_BYTES + 1)
  expect((await call({ body: big })).status).toBe(413)
  expect((await call({ body: big, headers: { 'content-length': '10' } })).status).toBe(413)
  expect((await call({ headers: { 'content-length': String(MAX_BYTES + 1) } })).status).toBe(413)
  expect(taken).toEqual([])
  expect(clips).toEqual([])
  expect((await call({ body: new Uint8Array(MAX_BYTES) })).status).toBe(200)
})

test.each([['free', 60], ['plus', 1000]] as const)('a %s account stops at %i clips', async (plan, cap) => {
  expect((await setup({ plan, used: cap - 1 }).call()).status).toBe(200)
  const full = setup({ plan, used: cap })
  const response = await full.call()
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual({ reason: 'cap' })
  expect(full.clips).toEqual([])
})

test('without a real session, or from anywhere else, nothing happens', async () => {
  const { call, taken } = setup()
  expect((await call({ headers: { authorization: '' } })).status).toBe(401)
  expect((await call({ headers: { authorization: 'Bearer sb_publishable_x' } })).status).toBe(401)
  expect((await call({ headers: { origin: 'https://evil.test' } })).status).toBe(403)
  expect((await call({ method: 'OPTIONS' })).status).toBe(204)
  expect((await call({ method: 'GET' })).status).toBe(405)
  expect(taken).toEqual([])
})

test('the words are never logged, even when something fails', async () => {
  const logged = (['log', 'info', 'warn', 'error', 'debug'] as const)
    .map(level => vi.spyOn(console, level).mockImplementation(() => {}))
  await setup().call()
  const failed = await setup({ heard: async () => { throw new Error('speech provider answered 500') } }).call()
  expect(failed.status).toBe(502)
  const said = logged.flatMap(spy => spy.mock.calls.flat()).join(' ')
  expect(said).toBe('speech provider answered 500')
})

test('the provider is sent the clip, the model and the language, and its error body goes no further', async () => {
  let sent: { url: string; init: RequestInit } | undefined
  const answer = (response: Response) => (async (url: string, init: RequestInit) => {
    sent = { url, init }
    return response
  }) as unknown as typeof fetch
  const clip = new Blob(['sound'], { type: 'audio/mp4' })

  expect(await groq('key', answer(Response.json({ text: ' call mom ' })))(clip, 'en')).toBe('call mom')
  const form = sent!.init.body as FormData
  expect(sent!.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions')
  expect(sent!.init.headers).toEqual({ Authorization: 'Bearer key' })
  expect([form.get('model'), form.get('language'), (form.get('file') as File).name])
    .toEqual(['whisper-large-v3-turbo', 'en', 'clip.mp4'])

  await expect(groq('key', answer(new Response('secret words', { status: 400 })))(clip, 'en'))
    .rejects.toThrow(/^speech provider answered 400$/)
})
