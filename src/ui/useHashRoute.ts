import { useEffect, useSyncExternalStore } from 'react'

export const routes = ['now', 'list', 'repeats', 'settings', 'doing'] as const
export type Route = (typeof routes)[number]

const fromHash = (): Route | null => {
  const name = window.location.hash.replace(/^#\/?/, '')
  return (routes as readonly string[]).includes(name) ? (name as Route) : null
}

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

/** Hash routes, because Pages has no server routing. Anything unknown goes to #/now. */
export function useHashRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const route = fromHash()
  useEffect(() => {
    if (!route) window.history.replaceState(null, '', '#/now')
  }, [route, hash])
  return route ?? 'now'
}
