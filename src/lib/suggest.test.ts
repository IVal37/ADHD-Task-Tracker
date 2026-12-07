import { expect, test } from 'vitest'
import { suggest, type Task } from './suggest.ts'

const today = '2026-12-06'
const T = (id: string, o: Partial<Task> = {}): Task => ({
  id, title: id, status: 'open', created_at: '2026-12-01', due_on: null, expires_on: null, hidden_until: null,
  effort: null, minutes: null, hands_on: null, important: false, skips: 0, ...o,
})
const list = [
  T('dishes', { effort: 1, minutes: 5, hands_on: true, expires_on: today }),
  T('taxes', { effort: 3, minutes: 60, important: true }),
  T('email landlord', { effort: 2, minutes: 5, important: true }),
  T('gym', { effort: 3, minutes: 60 }),
  T('laundry', { effort: 1, minutes: 20, hands_on: true }),
  T('meds refill', { effort: 1, minutes: 5, important: true, due_on: '2026-12-07' }),
  T('sort cables', { effort: 1, minutes: 20, hands_on: true }),
]
const ids = (r: ReturnType<typeof suggest>) => r.picks.map(p => p.task.id)

test('flat and low gets two easy tasks', () => {
  const r = suggest(list, { energy: 1, mood: 'low', minutes: 5 }, today)
  expect(ids(r)).toEqual(['meds refill', 'dishes'])
  expect(r.picks.every(p => p.slot === 'easy')).toBe(true)
})

test('charged gets a warm-up, then the hard important one', () => {
  const r = suggest(list, { energy: 3, mood: 'fine', minutes: 60 }, today)
  expect(ids(r)).toEqual(['meds refill', 'taxes'])
  expect(r.picks[1].slot).toBe('bigger')
})

test('avoid mode drops the avoided task and favours what matters', () => {
  const r = suggest(list, { energy: 2, mood: 'stressed', minutes: 60, avoiding: 'taxes' }, today)
  expect(ids(r)).toEqual(['meds refill', 'email landlord'])
  expect(r.avoiding?.id).toBe('taxes')
})

test('when nothing fits the time, offer a short start', () => {
  const r = suggest(list, { energy: 1, mood: 'low', minutes: 5 }, today, new Set(['dishes', 'meds refill', 'email landlord']))
  expect(r.picks[0].justStart).toBe(true)
})

test('low energy never hides a deadline', () => {
  const tasks = [T('rent', { effort: 3, minutes: 60, due_on: today }), T('a', { effort: 1, minutes: 5 }), T('b', { effort: 1, minutes: 5 })]
  expect(suggest(tasks, { energy: 1, mood: 'low', minutes: 5 }, today).dueToday.map(t => t.id)).toEqual(['rent'])
})

test('empty, hidden and single-task lists', () => {
  const c = { energy: 1, mood: 'low', minutes: 5 } as const
  expect(suggest([], c, today).picks).toEqual([])
  expect(suggest([T('later', { hidden_until: '2026-12-07' })], c, today).picks).toEqual([])
  expect(ids(suggest([T('only', { effort: 3, minutes: 60 })], c, today))).toEqual(['only'])
})
