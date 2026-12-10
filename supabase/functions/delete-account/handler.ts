// Deletes the caller's account and nothing else. Everything the user owns cascades from auth.users.
// Kept free of Deno, so it can be tested.
import { corsFor } from '../_shared/cors.ts'

export type Deps = {
  allowedOrigins: string[]
  /** Who this token belongs to, or null if it isn't a real session. */
  userFor(token: string): Promise<string | null>
  deleteUser(id: string): Promise<boolean>
}

export const handler = (deps: Deps) => async (request: Request): Promise<Response> => {
  const cors = corsFor(request, deps.allowedOrigins)
  if (!cors) return new Response(null, { status: 403 })
  const reply = (status: number) => new Response(null, { status, headers: cors })
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)

  // The id comes from the token, never from the request, so no one can name someone else.
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const user = token ? await deps.userFor(token) : null
  if (!user) return reply(401)
  return reply(await deps.deleteUser(user) ? 204 : 500)
}
