import { expect, test } from 'vitest'
import { repeatGroups } from './repeatList.ts'
import type { Repeat } from './repeats.ts'

const rule = (id: string, o: Partial<Repeat> = {}): Repeat => ({
  id, title: id, freq: 'daily', weekdays: [], month_day: null, interval_days: null,
  starts_on: '2026-12-01', paused: false, deleted_at: null, ...o,
})
const shape = (groups: ReturnType<typeof repeatGroups>) => groups.map(g => [g.key, g.rules.map(r => r.id)])

test('groups come in a fixed order, each sorted its own way', () => {
  const rules = [
    rule('long', { freq: 'interval', interval_days: 40 }),
    rule('short', { freq: 'interval', interval_days: 2 }),
    rule('late', { freq: 'monthly', month_day: 20 }),
    rule('early', { freq: 'monthly', month_day: 1 }),
    rule('sunday', { freq: 'weekly', weekdays: [0] }),
    rule('monday', { freq: 'weekly', weekdays: [1] }),
    rule('meds'), rule('dishes'),
  ]
  expect(shape(repeatGroups(rules))).toEqual([
    ['daily', ['dishes', 'meds']], ['weekly', ['monday', 'sunday']],
    ['monthly', ['early', 'late']], ['interval', ['short', 'long']],
  ])
})

test('paused rules stay, deleted ones leave unless Undo is showing', () => {
  const rules = [rule('a', { paused: true }), rule('b', { deleted_at: 'gone' })]
  expect(shape(repeatGroups(rules))).toEqual([['daily', ['a']]])
  expect(shape(repeatGroups(rules, new Set(['b'])))).toEqual([['daily', ['a', 'b']]])
})

test('an open row stays where it was while it is edited', () => {
  const was = rule('a')
  const now = rule('a', { title: 'z', freq: 'weekly', weekdays: [2] })
  expect(shape(repeatGroups([now, rule('m')], new Set(), was))).toEqual([['daily', ['a', 'm']]])
})
