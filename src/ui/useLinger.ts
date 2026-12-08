import { useEffect, useRef, useState, type FocusEvent } from 'react'

/**
 * Calls `onDone` after `ms`. Waits while keyboard focus is inside the element that gets the
 * returned handlers, then starts the time again. A tap or click does not hold it open.
 * Change `restart` to start the time again.
 */
export function useLinger(ms: number, onDone: (() => void) | undefined, restart?: unknown) {
  const [held, setHeld] = useState(false)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  const running = !!onDone && !held

  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => done.current?.(), ms)
    return () => window.clearTimeout(timer)
  }, [running, ms, restart])

  return {
    onFocus: (event: FocusEvent) => { if (event.target.matches(':focus-visible')) setHeld(true) },
    onBlur: (event: FocusEvent) => { if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false) },
  }
}
