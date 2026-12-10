// Turns one short clip into text. Nothing is stored, and neither the sound nor the words are logged.
// Kept free of Deno, so it can be tested.
import { corsFor } from '../_shared/cors.ts'

export const MAX_BYTES = 2 * 1024 * 1024
/** Clips a month. Plus is LAUNCH.md's fair use. */
export const CAPS = { free: 60, plus: 1000 } as const
// What the app can record: Chrome makes WebM, Safari MP4.
const TYPES = ['audio/webm', 'audio/mp4']

export type Deps = {
  allowedOrigins: string[]
  /** Who this token belongs to, or null if it isn't a real session. */
  userFor(token: string): Promise<string | null>
  planFor(user: string): Promise<keyof typeof CAPS>
  /** Takes one clip from this month. False when none are left. */
  takeUsage(user: string, cap: number): Promise<boolean>
  transcribe(audio: Blob, language: string): Promise<string>
}

/** The body, or null as soon as it is over the limit: a stated length can't be trusted. */
async function read(request: Request): Promise<Uint8Array<ArrayBuffer>[] | null> {
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  const reader = request.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_BYTES) {
      await reader.cancel()
      return null
    }
    parts.push(new Uint8Array(value))
  }
  return parts
}

export const handler = (deps: Deps) => async (request: Request): Promise<Response> => {
  const cors = corsFor(request, deps.allowedOrigins)
  if (!cors) return new Response(null, { status: 403 })
  const reply = (status: number, body?: object) =>
    body ? Response.json(body, { status, headers: cors }) : new Response(null, { status, headers: cors })
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)

  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const user = token ? await deps.userFor(token) : null
  if (!user) return reply(401)

  // Everything that can be refused is, before a clip is counted.
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!TYPES.includes(type)) return reply(415)
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return reply(413)
  const parts = await read(request)
  if (!parts) return reply(413)
  if (!parts.length) return reply(400)

  if (!await deps.takeUsage(user, CAPS[await deps.planFor(user)])) return reply(429, { reason: 'cap' })

  const asked = new URL(request.url).searchParams.get('lang') ?? ''
  try {
    const text = await deps.transcribe(new Blob(parts, { type }), /^[a-z]{2}$/.test(asked) ? asked : 'en')
    return reply(200, { text })
  } catch (error) {
    // Only what went wrong, never what was said.
    console.error(error instanceof Error ? error.message : 'transcribe failed')
    return reply(502)
  }
}
