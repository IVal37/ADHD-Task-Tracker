// Beta counts. Anyone may call it: there is no account here, by design. A user token, if one
// arrives, is ignored, so an install id is never tied to a person. Kept free of Deno, so it can be tested.
import { corsFor } from '../_shared/cors.ts'

/** Keep in step with `CountEvent` in src/data/counts.ts. A test checks they match. */
export const EVENTS = ['opened', 'added', 'checked_in', 'started', 'done', 'avoided'] as const

/** One request holds at most this many (day, event) totals. */
export const MOST = 50

export type Deps = {
  allowedOrigins: string[]
  /** Adds to a day's count. False when the database refuses the day or number. Throws if it can't be reached. */
  add(install: string, day: string, event: string, n: number): Promise<boolean>
  /** Only how many: never the install id. */
  log(rows: number): void
}

type Count = { day: string; event: string; n: number }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const isDay = (day: unknown) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
const isCount = (c: Partial<Count> | null): c is Count =>
  !!c && isDay(c.day) && (EVENTS as readonly unknown[]).includes(c.event)
  && Number.isInteger(c.n) && c.n! >= 1 && c.n! <= 500

export const handler = (deps: Deps) => async (request: Request): Promise<Response> => {
  const cors = corsFor(request, deps.allowedOrigins)
  if (!cors) return new Response(null, { status: 403 })
  const reply = (status: number) => new Response(null, { status, headers: cors })
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)

  const body = await request.json().catch(() => null) as { install_id?: unknown; counts?: unknown } | null
  const counts = body?.counts
  if (typeof body?.install_id !== 'string' || !uuid.test(body.install_id)) return reply(400)
  if (!Array.isArray(counts) || !counts.length || counts.length > MOST || !counts.every(isCount)) return reply(400)

  let added = 0
  try {
    for (const { day, event, n } of counts) if (await deps.add(body.install_id, day, event, n)) added++
  } catch {
    return reply(503) // the phone keeps them and tries again
  }
  deps.log(added)
  return reply(204)
}
