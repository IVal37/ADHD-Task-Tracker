// A new version waits until the user taps Update, or until the app is next fully closed.
// The service worker's register function is passed in, so this can be tested without one.
import { useSyncExternalStore } from 'react'

type Register = (options: { immediate?: boolean; onNeedRefresh?: () => void }) => (reload?: boolean) => Promise<void>

let ready = false
let apply: ((reload?: boolean) => Promise<void>) | null = null
const listeners = new Set<() => void>()

export function watchForUpdates(register: Register): void {
  apply = register({
    immediate: true,
    onNeedRefresh() {
      ready = true
      listeners.forEach(tell => tell())
    },
  })
}

export const updateReady = () => ready

function subscribe(tell: () => void) {
  listeners.add(tell)
  return () => { listeners.delete(tell) }
}

/** True once a new version is waiting. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(subscribe, updateReady)
}

/** Moves to the new version and reloads. */
export function update(): Promise<void> {
  return apply ? apply(true) : Promise.resolve()
}
