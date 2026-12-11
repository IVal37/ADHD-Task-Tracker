// After a move the user made, focus goes to the top of what they moved to, so a screen reader
// starts there and the keyboard doesn't fall back to the top of the page.
import { useEffect, useRef } from 'react'

const MOST_FRAMES = 60

/**
 * Focuses the lit area's heading if there is one, else the screen's h1. Waits while the screen
 * is still loading (`aria-busy`), for at most about a second.
 */
export function focusArrival(): void {
  let frames = 0
  const look = () => {
    const main = document.querySelector('main')
    if ((!main || main.getAttribute('aria-busy') === 'true') && ++frames < MOST_FRAMES) {
      requestAnimationFrame(look)
      return
    }
    const target = main?.querySelector<HTMLElement>('.door h2') ?? main?.querySelector<HTMLElement>('h1')
    if (!target) return
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1
    target.focus({ preventScroll: true })
  }
  requestAnimationFrame(look)
}

/** Calls focusArrival whenever `where` changes, but not on the first open. Keeps the page title in step. */
export function useArrival(where: string, title: string): void {
  const opened = useRef(false)
  useEffect(() => {
    document.title = title
  }, [title])
  useEffect(() => {
    if (opened.current) focusArrival()
    opened.current = true
  }, [where])
}
