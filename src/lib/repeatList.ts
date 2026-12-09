// src/lib/repeatList.ts. Pure. How the Repeats screen groups and orders rules (SPEC 3.4).
import type { Repeat } from './repeats.ts'

export const GROUPS = ['daily', 'weekly', 'monthly', 'interval'] as const
export type Group = (typeof GROUPS)[number]

const mondayFirst = (day: number) => (day + 6) % 7
const rank = (r: Repeat) =>
  r.freq === 'weekly' ? mondayFirst(r.weekdays[0])
  : r.freq === 'monthly' ? r.month_day!
  : r.freq === 'interval' ? r.interval_days!
  : 0

/**
 * Non-empty groups, in a fixed order. `keep` holds just-deleted rules while Undo is offered.
 * `pinned` is a rule as it was when its row opened, so the row doesn't move while being edited.
 */
export function repeatGroups<T extends Repeat>(repeats: T[], keep: ReadonlySet<string> = new Set(), pinned?: Repeat) {
  const placed = repeats
    .filter(r => !r.deleted_at || keep.has(r.id))
    .map(rule => ({ rule, at: pinned?.id === rule.id ? pinned : rule }))
    .sort((a, b) => rank(a.at) - rank(b.at) || a.at.title.localeCompare(b.at.title) || a.rule.id.localeCompare(b.rule.id))
  return GROUPS
    .map(key => ({ key, rules: placed.filter(p => p.at.freq === key).map(p => p.rule) }))
    .filter(group => group.rules.length)
}
