import { expect, test } from 'vitest'
import { anchoredRule, parseCapture, type RepeatDraft } from './capture.ts'

const monday = '2026-12-07'
const repeat = (o: Partial<RepeatDraft>): RepeatDraft => ({
  freq: 'daily', weekdays: [], month_day: null, interval_days: null, starts_on: monday, ...o,
})
const oneTime = (title: string, due_on: string | null = null) => ({ title, due_on, repeat: null })
const repeating = (title: string, o: Partial<RepeatDraft> = {}) => ({ title, due_on: null, repeat: repeat(o) })

// Every row of the capture table in SPEC 3.1.
test.each([
  ['call mom tomorrow', oneTime('call mom', '2026-12-08')],
  ['take meds every day', repeating('take meds')],
  ['trash every thursday', repeating('trash', { freq: 'weekly', weekdays: [4], starts_on: '2026-12-10' })],
  ['pay rent monthly on the 1st', repeating('pay rent', { freq: 'monthly', month_day: 1, starts_on: '2027-01-01' })],
  ['water plants every 3 days', repeating('water plants', { freq: 'interval', interval_days: 3 })],
  ['gym on weekdays', repeating('gym', { weekdays: [1, 2, 3, 4, 5] })],
  ['read Daily Stoic', oneTime('read Daily Stoic')],
  ['email Sam friday', oneTime('email Sam', '2026-12-11')],
])('capture table: %s', (text, expected) => {
  expect(parseCapture(text, monday)).toEqual(expected)
})

test('on the named weekday, a repeat starts today and a due date means next week', () => {
  expect(parseCapture('trash every monday', monday)).toEqual(repeating('trash', { freq: 'weekly', weekdays: [1] }))
  expect(parseCapture('email Sam monday', monday)).toEqual(oneTime('email Sam', '2026-12-14'))
})

test.each([
  ['stretch daily', repeating('stretch')],
  ['review budget weekly', repeating('review budget', { freq: 'weekly', weekdays: [1] })],
  ['back up laptop monthly', repeating('back up laptop', { freq: 'monthly', month_day: 7 })],
  ['back up laptop every month', repeating('back up laptop', { freq: 'monthly', month_day: 7 })],
  ['pay card every month on the 22nd', repeating('pay card', { freq: 'monthly', month_day: 22, starts_on: '2026-12-22' })],
  ['invoice monthly on the 31st', repeating('invoice', { freq: 'monthly', month_day: 31, starts_on: '2026-12-31' })],
  ['stretch every 1 day', repeating('stretch')],
  ['stretch every weekday', repeating('stretch', { weekdays: [1, 2, 3, 4, 5] })],
  ['hike on weekends', repeating('hike', { weekdays: [0, 6], starts_on: '2026-12-12' })],
  ['Call Mom TOMORROW', oneTime('Call Mom', '2026-12-08')],
  ['  call mom,  tomorrow.  ', oneTime('call mom', '2026-12-08')],
  ['call mom today', oneTime('call mom', monday)],
  ['submit form by friday', oneTime('submit form', '2026-12-11')],
  ['dentist on friday', oneTime('dentist', '2026-12-11')],
])('also understands: %s', (text, expected) => {
  expect(parseCapture(text, monday)).toEqual(expected)
})

test.each([
  'tomorrow',
  'every day',
  'every thursday',
  'water plants every 400 days',
  'water plants every 0 days',
  'pay rent monthly on the 32nd',
  'read the daily news',
  'buy a gift for friday',
  'call mom next friday',
  'water plants every other thursday',
  'the day after tomorrow',
  'shop black friday',
  'think about tomorrow',
])('unsure, so kept as typed: %s', text => {
  expect(parseCapture(text, monday)).toEqual(oneTime(text))
})

test('the Daily, Weekly and Monthly choices are anchored to today', () => {
  expect(anchoredRule('daily', monday)).toEqual(repeat({}))
  expect(anchoredRule('weekly', monday)).toEqual(repeat({ freq: 'weekly', weekdays: [1] }))
  expect(anchoredRule('monthly', '2027-01-31')).toEqual(repeat({ freq: 'monthly', month_day: 31, starts_on: '2027-01-31' }))
})
