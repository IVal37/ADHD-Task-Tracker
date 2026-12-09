import { expect, test } from 'vitest'
import { isIphoneTab } from './platform.ts'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36'

test('only an iPhone browser tab is asked to install first', () => {
  expect(isIphoneTab(iphone, false)).toBe(true)
  expect(isIphoneTab(iphone, true)).toBe(false)
  expect(isIphoneTab(android, false)).toBe(false)
})
