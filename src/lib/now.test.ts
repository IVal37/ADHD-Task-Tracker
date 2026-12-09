import { expect, test } from 'vitest'
import { avoidChoices, avoidDue, doingMinutes, nowView, offerReady, type NowTask, type Session } from './now.ts'

const today = '2026-12-08'
const T = (id: string, o: Partial<NowTask> = {}): NowTask => ({
  id, title: id, status: 'open', created_at: '2026-12-01', due_on: null, expires_on: null, hidden_until: null,
  effort: null, minutes: null, hands_on: null, important: false, skips: 0, deleted_at: null, done_at: null,
  first_step: null, ...o,
})
const session = (o: Partial<Session> = {}): Session =>
  ({ energy: 2, mood: 'fine', minutes: 20, passed: [], avoid_since: null, offered: false, ...o })

test('the state follows the list, the answers and the rest day', () => {
  expect(nowView([], undefined, null, today).kind).toBe('empty')
  expect(nowView([T('done', { status: 'done' }), T('gone', { deleted_at: 'x' })], undefined, null, today).kind).toBe('empty')
  expect(nowView([T('a', { hidden_until: '2026-12-09' })], session(), null, today).kind).toBe('allHidden')
  expect(nowView([T('a')], undefined, null, today).kind).toBe('checkin')
  expect(nowView([T('a')], session(), null, today).kind).toBe('picks')
  expect(nowView([T('a')], session({ passed: ['a'] }), null, today).kind).toBe('everything')
  expect(nowView([T('a')], undefined, today, today).kind).toBe('rest')
  expect(nowView([T('a')], undefined, '2026-12-07', today).kind).toBe('checkin')
})

test('a passed task due today still shows in the due line', () => {
  const view = nowView([T('rent', { due_on: today })], session({ passed: ['rent'] }), null, today)
  expect(view).toMatchObject({ kind: 'everything', dueToday: [{ id: 'rent' }] })
})

test('picks carry guessed estimates, which the stored task does not', () => {
  const tasks = [T('dishes')]
  const view = nowView(tasks, session(), null, today)
  expect(view).toMatchObject({ kind: 'picks', picks: [{ task: { effort: 1, minutes: 5 } }] })
  expect(tasks[0].effort).toBeNull()
})

test('a rest day lists only what is due today or earlier, soonest and most important first', () => {
  const view = nowView([
    T('later', { due_on: '2026-12-09' }), T('none'), T('now', { due_on: today }),
    T('old', { due_on: '2026-12-01' }), T('big', { due_on: today, important: true }),
    T('hidden', { due_on: today, hidden_until: '2026-12-09' }),
  ], undefined, today, today)
  expect(view.kind === 'rest' && view.due.map(t => t.id)).toEqual(['old', 'big', 'now'])
})

test('avoid choices put important ones first, then by due date and age', () => {
  const tasks = [
    T('old'), T('due', { due_on: '2026-12-10' }), T('big', { important: true }),
    T('bigdue', { important: true, due_on: '2026-12-20' }), T('done', { status: 'done' }),
  ]
  expect(avoidChoices(tasks, today).map(t => t.id)).toEqual(['bigdue', 'big', 'due', 'old'])
})

test('the offer waits for two things finished since avoiding, and comes once', () => {
  const since = '2026-12-08T10:00:00.000Z'
  const done = (id: string, at: string) => T(id, { status: 'done', done_at: at })
  const s = session({ avoiding: 'taxes', avoid_since: since })
  const before = done('early', '2026-12-08T09:00:00.000Z')
  const one = done('a', '2026-12-08T11:00:00.000Z')
  const two = done('b', '2026-12-08T12:00:00.000Z')
  expect(offerReady([before, one], s)).toBe(false)
  expect(offerReady([before, one, two], s)).toBe(true)
  expect(offerReady([one, done('taxes', '2026-12-08T12:00:00.000Z')], s)).toBe(false)
  expect(offerReady([one, two], { ...s, offered: true })).toBe(false)
  expect(offerReady([one, two], session())).toBe(false)
})

test('the avoid line names a deadline only when it is today or tomorrow', () => {
  expect(avoidDue(T('a'), today)).toBeNull()
  expect(avoidDue(T('a', { due_on: '2026-12-01' }), today)).toBe('today')
  expect(avoidDue(T('a', { due_on: today }), today)).toBe('today')
  expect(avoidDue(T('a', { due_on: '2026-12-09' }), today)).toBe('tomorrow')
  expect(avoidDue(T('a', { due_on: '2026-12-10' }), today)).toBeNull()
})

test('the bar runs for the estimate, 20 minutes if unknown, 5 for a short start', () => {
  expect(doingMinutes(T('a', { minutes: 60 }))).toBe(60)
  expect(doingMinutes(T('a'))).toBe(20)
  expect(doingMinutes(T('a', { minutes: 60 }), true)).toBe(5)
})
