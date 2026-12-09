import { expect, type Page } from '@playwright/test'

/**
 * Counts visible elements painted with `--lit`, as a background or a border.
 * One lit thing per screen (CLAUDE.md rule 1). Phase 4 reuses this for every Now state.
 */
export async function litCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    // Let the browser resolve the token to rgb(), whatever theme or contrast mode is active.
    const probe = document.createElement('span')
    probe.style.color = 'var(--lit)'
    document.body.append(probe)
    const lit = getComputedStyle(probe).color
    probe.remove()

    const borders = ['borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'] as const
    return [...document.querySelectorAll('body *')].filter(el => {
      // Also skips anything inside a hidden parent.
      if (!el.checkVisibility({ visibilityProperty: true })) return false
      const s = getComputedStyle(el)
      if (s.backgroundColor === lit) return true
      return borders.some(side => s[side] === lit && parseFloat(s[side.replace('Color', 'Width') as 'borderTopWidth']) > 0)
    }).length
  })
}

export async function expectAtMostOneLit(page: Page) {
  expect(await litCount(page), 'elements using --lit').toBeLessThanOrEqual(1)
}
