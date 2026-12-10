// Which way the mic works on this device right now (SPEC 3.2).

export type Layer = 'browser' | 'cloud' | 'dictation'

export type VoiceDevice = {
  online: boolean
  /** The browser has speech recognition, which doesn't mean it works. */
  recognizer: boolean
  speechFailed: boolean
  signedIn: boolean
  recorder: boolean
}

/** Offline is temporary: nothing is tried, so nothing about the device is remembered. */
export function voiceLayer({ online, recognizer, speechFailed, signedIn, recorder }: VoiceDevice): Layer {
  if (!online) return 'dictation'
  if (recognizer && !speechFailed) return 'browser'
  return signedIn && recorder ? 'cloud' : 'dictation'
}
