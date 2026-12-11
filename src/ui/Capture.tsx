import { useEffect, useRef, useState, type FormEvent } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from './saveNote.ts'
import { db } from '../data/db.ts'
import { getLocal, setLocal } from '../data/local.ts'
import { addTask, setKind, type Saved } from '../data/tasks.ts'
import { today } from '../data/today.ts'
import { canTranscribe, transcribe } from '../data/voice.ts'
import { KINDS, type Kind } from '../lib/capture.ts'
import { readAdd } from './addParam.ts'
import { Choices } from './Choices.tsx'
import { ruleText } from './format.ts'
import { Mic } from './icons.tsx'
import { canRecord, record } from './recorder.ts'
import { ASKING_MS, listen, recognizerClass, START_MS } from './speech.ts'
import { useLinger } from './useLinger.ts'
import { voiceLayer } from './voice.ts'

const CHOICE_MS = 8000
const report = (error: unknown) => console.error(error)

/** `kind` is null when the words made a rule the four choices don't cover, and `rule` then says it. */
type Offer = { saved: Saved; kind: Kind | null; rule: string | null }

async function offerFor(saved: Saved): Promise<Offer> {
  const rule = saved.repeatId ? await db.repeats.get(saved.repeatId) : undefined
  if (!rule) return { saved, kind: 'once', rule: null }
  const plain = rule.freq === 'weekly' || rule.freq === 'monthly' || (rule.freq === 'daily' && !rule.weekdays.length)
  return plain ? { saved, kind: rule.freq as Kind, rule: null } : { saved, kind: null, rule: ruleText(rule) }
}

async function micAsking(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'prompt'
  } catch {
    return false
  }
}

type Props = {
  /** Told when Add appears or goes, so anything else lit can step back. */
  onTyping?: (typing: boolean) => void
  /** Doing and first run: save and hand back, without the how-often choices. */
  onSaved?: (title: string) => void
  focus?: boolean
}

export function Capture({ onTyping, onSaved, focus }: Props) {
  const [fromUrl] = useState(() => readAdd(window.location.search))
  const [text, setText] = useState(fromUrl ?? '')
  const [offer, setOffer] = useState<Offer | null>(null)
  const [said, setSaid] = useState('')
  const [note, setNote] = useState('')
  // What the mic is doing. `listening` is the browser's own speech; the others are layer 3.
  const [voice, setVoice] = useState<'opening' | 'listening' | 'recording' | 'writing' | null>(null)
  // While the mic is opening, the mic button already stops it.
  const hearing = voice === 'opening' || voice === 'listening' || voice === 'recording'
  const field = useRef<HTMLInputElement>(null)
  const session = useRef<{ stop(): void; cancel(): void } | null>(null)
  const queue = useRef(Promise.resolve())
  const latest = useRef<Offer | null>(null)
  const speaking = useRef(false)

  // Read once, then leave the URL, so a reload doesn't fill the field again.
  useEffect(() => {
    if (fromUrl === null) return
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    field.current?.focus()
  }, [fromUrl])

  useEffect(() => () => session.current?.cancel(), [])

  useEffect(() => { if (focus) field.current?.focus() }, [focus])

  const typing = text.trim() !== ''
  useEffect(() => {
    onTyping?.(typing)
    return () => onTyping?.(false)
  }, [typing, onTyping])

  const show = (next: Offer | null) => {
    latest.current = next
    setOffer(next)
  }
  const linger = useLinger(CHOICE_MS, offer ? () => show(null) : undefined, offer)

  // One write at a time, so quick taps can't cross each other.
  const inTurn = (work: () => Promise<void>) => {
    queue.current = queue.current.then(work).catch(report)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const typed = text
    if (!typed.trim()) return
    session.current?.cancel()
    // Clear at once: the next thought doesn't wait for the database.
    setText('')
    setNote('')
    field.current?.focus()
    inTurn(async () => {
      try {
        const saved = await addTask(typed, await today())
        if (!saved) return
        if (onSaved) return onSaved(saved.title)
        show(await offerFor(saved))
        setSaid(copy.capture.saved(saved.title))
      } catch (error) {
        // The words go back in the field, so nothing typed is lost.
        setText(now => now || typed)
        couldntSave(error)
      }
    })
  }

  const pick = (kind: Kind) => {
    inTurn(async () => {
      const current = latest.current
      if (!current || current.kind === kind) return
      const saved = await setKind(current.saved, kind, await today())
      show({ saved, kind, rule: null })
    })
  }

  // Spoken words go into the field for a look before Add.
  const put = (words: string) => setText(before => (before.trim() ? `${before.trim()} ${words}` : words))

  const dictation = () => {
    field.current?.focus()
    setNote(copy.capture.useDictation)
  }

  const browserSpeech = async (Class: NonNullable<ReturnType<typeof recognizerClass>>) => {
    const asking = await micAsking()
    // "Listening" shows on the browser's start event, as "Recording" waits for the mic.
    const current = listen(Class, copy.locale, asking ? ASKING_MS : START_MS, () => setVoice('listening'))
    session.current = current
    setVoice('opening')
    const heard = await current.done
    if (heard.kind === 'text') put(heard.text)
    if (heard.kind === 'nothing') setNote(copy.capture.nothingHeard)
    if (heard.kind === 'blocked') setNote(copy.capture.micBlocked)
    if (heard.kind === 'no-network') setNote(copy.capture.useDictation)
    return heard.kind
  }

  const cloudSpeech = async () => {
    // "Recording" shows once the mic is really open, so the first words aren't lost to a slow start.
    const current = record(() => setVoice('recording'))
    session.current = current
    setVoice('opening')
    const recorded = await current.done
    if (recorded.kind === 'nothing') setNote(copy.capture.nothingHeard)
    if (recorded.kind === 'blocked') setNote(copy.capture.micBlocked)
    if (recorded.kind === 'unavailable') dictation()
    if (recorded.kind !== 'clip') return
    setVoice('writing')
    const written = await transcribe(recorded.clip, copy.locale)
    if (written.kind === 'text') put(written.text)
    if (written.kind === 'nothing') setNote(copy.capture.nothingHeard)
    if (written.kind === 'cap') setNote(copy.capture.noClips)
    if (written.kind === 'unreachable') setNote(copy.capture.useDictation)
  }

  const speak = async () => {
    if (hearing) return session.current?.stop()
    if (speaking.current) return
    speaking.current = true
    setNote('')
    try {
      const Class = recognizerClass()
      const device = {
        online: navigator.onLine, recognizer: !!Class, speechFailed: await getLocal('speech_failed'),
        signedIn: await canTranscribe(), recorder: canRecord(),
      }
      let layer = voiceLayer(device)
      if (layer === 'browser' && await browserSpeech(Class!) === 'unavailable') {
        await setLocal('speech_failed', true)
        // The same tap carries on with the cloud, where there is one.
        layer = voiceLayer({ ...device, speechFailed: true })
      }
      if (layer === 'cloud') await cloudSpeech()
      if (layer === 'dictation') dictation()
    } finally {
      speaking.current = false
      setVoice(null)
    }
  }

  return (
    <div className="capture-area">
      {offer && (
        <div className="offer" {...linger}>
          <p className="offer-title">{offer.saved.title}</p>
          {offer.rule && <p className="quiet small">{offer.rule}</p>}
          <Choices label={copy.capture.howOften} options={KINDS} names={copy.kinds} selected={offer.kind} onPick={pick} keepFocus />
        </div>
      )}
      <p className="capture-note small" role="status">{voice === 'opening' ? '' : voice ? copy.capture[voice] : note}</p>
      <form className="capture" onSubmit={submit}>
        <input
          ref={field} type="text" value={text} maxLength={300} enterKeyHint="done" autoComplete="off"
          aria-label={copy.capture.label} placeholder={copy.capture.label}
          onChange={event => { setText(event.target.value); setNote('') }}
        />
        {typing && (
          <button type="submit" className="add" onMouseDown={event => event.preventDefault()}>{copy.capture.add}</button>
        )}
        <button
          type="button" className="mic" data-listening={hearing || undefined}
          aria-label={hearing ? copy.capture.stopMic : copy.capture.mic}
          onClick={() => { speak().catch(report) }}
        >
          <Mic />
        </button>
      </form>
      <p className="visually-hidden" aria-live="polite">{said}</p>
    </div>
  )
}
