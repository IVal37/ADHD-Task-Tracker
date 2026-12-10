import { expect, test } from 'vitest'
import { voiceLayer, type VoiceDevice } from './voice.ts'

const all: VoiceDevice = { online: true, recognizer: true, speechFailed: false, signedIn: true, recorder: true }

test.each<[string, Partial<VoiceDevice>, string]>([
  ['the browser comes first', {}, 'browser'],
  ['even signed out', { signedIn: false }, 'browser'],
  ['offline, nothing is tried', { online: false }, 'dictation'],
  ['a failed device records', { speechFailed: true }, 'cloud'],
  ['so does a browser without speech', { recognizer: false }, 'cloud'],
  ['signed out, there is no cloud', { speechFailed: true, signedIn: false }, 'dictation'],
  ['nor without a recorder', { speechFailed: true, recorder: false }, 'dictation'],
])('%s', (_name, change, layer) => {
  expect(voiceLayer({ ...all, ...change })).toBe(layer)
})
