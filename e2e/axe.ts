import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

/** Every axe rule, or only colour contrast for a second look in another theme. */
export async function expectNoAxe(page: Page, name: string, only?: 'color-contrast') {
  const builder = new AxeBuilder({ page })
  if (only) builder.withRules([only])
  const { violations } = await builder.analyze()
  const found = violations.map(v => ({
    rule: v.id, impact: v.impact,
    where: v.nodes.slice(0, 3).map(n => `${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`),
  }))
  expect(found, `axe: ${name}`).toEqual([])
}
