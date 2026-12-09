// Only the app's own addresses may call from a browser. They are listed in the ALLOWED_ORIGINS secret.

export const originsFrom = (list: string | undefined) =>
  (list ?? '').split(',').map(origin => origin.trim().replace(/\/$/, '')).filter(Boolean)

/** The headers to answer with, or null for a browser calling from somewhere else. */
export function corsFor(request: Request, allowed: string[]): Record<string, string> | null {
  const origin = request.headers.get('origin')
  if (!origin) return {}
  if (!allowed.includes(origin)) return null
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}
