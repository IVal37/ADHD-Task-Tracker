import { expect, test } from 'vitest'
import { guess, withGuess } from './guess.ts'

test('the two examples in the spec', () => {
  expect(guess('Do the dishes')).toEqual({ effort: 1, minutes: 5, hands_on: true })
  expect(guess('taxes')).toEqual({ effort: 3, minutes: 60, hands_on: false })
})

test('unknown words stay empty, and only whole words count', () => {
  expect(guess('ponder the garden')).toEqual({})
  expect(guess('recall the syntax')).toEqual({})
  expect(guess('')).toEqual({})
})

test('simple plurals and capitals match', () => {
  expect(guess('Emails')).toEqual(guess('email'))
  expect(guess('TAX forms')).toEqual(guess('taxes'))
})

test('the most demanding word wins', () => {
  expect(guess('email about taxes')).toEqual(guess('taxes'))
  expect(guess('pay the bills')).toEqual(guess('bills'))
})

test('anything the user set wins', () => {
  const task = { title: 'dishes', effort: 3, minutes: null, hands_on: false }
  expect(withGuess(task)).toEqual({ title: 'dishes', effort: 3, minutes: 5, hands_on: false })
  expect(task.minutes).toBeNull()
  const unknown = { title: 'ponder', effort: null, minutes: null, hands_on: null }
  expect(withGuess(unknown)).toEqual(unknown)
})
