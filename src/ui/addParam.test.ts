import { expect, test } from 'vitest'
import { readAdd } from './addParam.ts'

test('reads ?add=, and nothing otherwise', () => {
  expect(readAdd('?add=buy%20milk')).toBe('buy milk')
  expect(readAdd('?add=')).toBe('')
  expect(readAdd('')).toBeNull()
  expect(readAdd('?utm_source=x')).toBeNull()
})

test('joins what the share menu sends, without repeating a link', () => {
  expect(readAdd('?title=Recipe&text=https%3A%2F%2Fa.example%2Fb&url=https%3A%2F%2Fa.example%2Fb'))
    .toBe('Recipe https://a.example/b')
})
