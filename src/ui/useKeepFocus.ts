import { useLayoutEffect, type RefObject } from 'react'

/**
 * When a row leaves while focus is inside it, focus moves to the row after it, or before it, or
 * the heading of its section, instead of falling back to the top of the page.
 */
export function useKeepFocus(row: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = row.current
    return () => {
      if (!element || !element.contains(document.activeElement)) return
      const near = (element.nextElementSibling ?? element.previousElementSibling)
        ?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled])')
      const heading = element.closest('section')?.querySelector<HTMLElement>('h2 button, h2')
      const target = near ?? heading
      if (!target) return
      if (!target.matches('input, button, a, [tabindex]')) target.tabIndex = -1
      target.focus({ preventScroll: true })
    }
  }, [row])
}
