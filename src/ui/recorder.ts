// Layer 3's recording: up to a minute from the mic, in whichever format this browser makes.

export const MAX_MS = 60_000
const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

export type Recorded =
  | { kind: 'clip'; clip: Blob }
  | { kind: 'nothing' }
  | { kind: 'blocked' }      // the mic was refused
  | { kind: 'unavailable' }  // there is no mic to use
  | { kind: 'cancelled' }

const type = () =>
  typeof MediaRecorder === 'undefined' ? undefined : TYPES.find(t => MediaRecorder.isTypeSupported(t))

export const canRecord = () => !!type() && !!navigator.mediaDevices?.getUserMedia

/** `onStart` runs once the mic is open and recording, which can be a moment after the tap. */
export function record(onStart?: () => void) {
  let recorder: MediaRecorder | undefined
  let ending: 'stop' | 'cancel' | null = null
  const end = (how: 'stop' | 'cancel') => {
    ending = how
    if (recorder?.state === 'recording') recorder.stop()
  }

  const run = async (): Promise<Recorded> => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      const name = (error as Error).name
      return { kind: name === 'NotAllowedError' || name === 'SecurityError' ? 'blocked' : 'unavailable' }
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // Stopped or cancelled while the browser was still asking for the mic.
      if (ending) return { kind: ending === 'cancel' ? 'cancelled' : 'nothing' }
      const mimeType = type()!
      // Enough for speech, and a full minute stays far under the server's 2 MB.
      const current = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })
      recorder = current
      const parts: Blob[] = []
      current.ondataavailable = event => { if (event.data.size) parts.push(event.data) }
      await new Promise<void>((stopped, failed) => {
        current.onstop = () => stopped()
        current.onerror = () => failed(new Error('recording failed'))
        current.start()
        onStart?.()
        timer = setTimeout(() => end('stop'), MAX_MS)
      })
      if ((ending as string | null) === 'cancel') return { kind: 'cancelled' }
      const clip = new Blob(parts, { type: mimeType.split(';')[0] })
      return clip.size ? { kind: 'clip', clip } : { kind: 'nothing' }
    } catch {
      return { kind: 'unavailable' }
    } finally {
      clearTimeout(timer)
      // Lets go of the mic, so the phone stops showing that it is on.
      stream.getTracks().forEach(track => track.stop())
    }
  }

  return { done: run(), stop: () => end('stop'), cancel: () => end('cancel') }
}
