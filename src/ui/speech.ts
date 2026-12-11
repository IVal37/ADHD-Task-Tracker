// Layer 2 of SPEC 3.2: the browser's own speech recognition. Checking that it exists is not enough.

export type Heard =
  | { kind: 'text'; text: string }
  | { kind: 'nothing' }      // listened and caught no words
  | { kind: 'blocked' }      // the mic was refused
  | { kind: 'unavailable' }  // this device can't do it: remember that
  | { kind: 'no-network' }
  | { kind: 'cancelled' }

export type Recognizer = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onstart: (() => void) | null
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
export type RecognizerClass = new () => Recognizer

export function recognizerClass(): RecognizerClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const START_MS = 2000
// The browser's "allow the mic?" question holds back the start event while the person reads it.
export const ASKING_MS = 20_000

const ERRORS: Record<string, Heard['kind']> = {
  'no-speech': 'nothing', 'not-allowed': 'blocked', 'service-not-allowed': 'unavailable',
  'audio-capture': 'unavailable', 'language-not-supported': 'unavailable', network: 'no-network', aborted: 'cancelled',
}

/** `onStart` runs on the browser's start event: only then is it really listening. */
export function listen(Class: RecognizerClass, lang: string, startMs = START_MS, onStart?: () => void) {
  let finish: (heard: Heard) => void = () => {}
  let recognizer: Recognizer | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const done = new Promise<Heard>(resolve => {
    finish = heard => {
      clearTimeout(timer)
      resolve(heard)
    }
  })

  try {
    const r = new Class()
    recognizer = r
    r.lang = lang
    r.interimResults = false
    r.continuous = false
    r.onstart = () => {
      clearTimeout(timer)
      onStart?.()
    }
    r.onresult = event => {
      const text = Array.from(event.results, result => result[0].transcript).join(' ').trim()
      finish(text ? { kind: 'text', text } : { kind: 'nothing' })
    }
    r.onerror = event => finish({ kind: ERRORS[event.error] ?? 'nothing' } as Heard)
    r.onend = () => finish({ kind: 'nothing' })
    timer = setTimeout(() => {
      finish({ kind: 'unavailable' })
      r.abort()
    }, startMs)
    r.start()
  } catch {
    finish({ kind: 'unavailable' })
  }

  return {
    done,
    stop: () => recognizer?.stop(),
    cancel: () => {
      finish({ kind: 'cancelled' })
      recognizer?.abort()
    },
  }
}
