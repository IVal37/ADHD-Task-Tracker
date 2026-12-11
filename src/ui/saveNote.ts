// One shared line for a save that didn't go through. A newer message replaces the older one,
// so nothing stacks, and moving to another screen clears it.
import { useSyncExternalStore } from 'react'
import { copy } from '../copy.ts'

let note = ''
const listeners = new Set<() => void>()
const tell = () => listeners.forEach(listener => listener())

/** For a write that failed: logs it and says so on screen. */
export function couldntSave(error: unknown): void {
  console.error(error)
  note = copy.errors.couldntSave
  tell()
}

export function clearSaveNote(): void {
  if (!note) return
  note = ''
  tell()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useSaveNote = () => useSyncExternalStore(subscribe, () => note)
