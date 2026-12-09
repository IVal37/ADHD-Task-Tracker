import { useEffect, useRef, useState, type FormEvent } from 'react'
import { copy } from '../copy.ts'
import { db } from '../data/db.ts'
import { getLocal, setLocal } from '../data/local.ts'
import { addTask, setKind, type Saved } from '../data/tasks.ts'
import { today } from '../data/today.ts'
import { KINDS, type Kind } from '../lib/capture.ts'
import { readAdd } from './addParam.ts'
import { Choices } from './Choices.tsx'
import { ruleText } from './format.ts'
import { Mic } from './icons.tsx'
import { ASKING_MS, listen, recognizerClass, START_MS } from './speech.ts'
import { useLinger } from './useLinger.ts'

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
  const [listening, setListening] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const session = useRef<ReturnType<typeof listen> | null>(null)
  const queue = useRef(Promise.resolve())
  const latest = useRef<Offer | null>(null)
  const starting = useRef(false)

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
        setText(now => now || typed)
        throw error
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

  const speak = async () => {
    if (listening) return session.current?.stop()
    if (starting.current) return
    starting.current = true
    setNote('')
    const Class = recognizerClass()
    // Offline is temporary, so don't try and don't remember anything.
    if (!Class || !navigator.onLine || await getLocal('speech_failed')) {
      starting.current = false
      field.current?.focus()
      return setNote(copy.capture.useDictation)
    }
    setListening(true)
    const current = listen(Class, copy.locale, await micAsking() ? ASKING_MS : START_MS)
    session.current = current
    starting.current = false
    const heard = await current.done
    setListening(false)
    if (heard.kind === 'text') setText(before => (before.trim() ? `${before.trim()} ${heard.text}` : heard.text))
    if (heard.kind === 'nothing') setNote(copy.capture.nothingHeard)
    if (heard.kind === 'blocked') setNote(copy.capture.micBlocked)
    if (heard.kind === 'no-network') setNote(copy.capture.useDictation)
    if (heard.kind === 'unavailable') {
      setNote(copy.capture.useDictation)
      await setLocal('speech_failed', true)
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
      <p className="capture-note small" role="status">{listening ? copy.capture.listening : note}</p>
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
          type="button" className="mic" data-listening={listening || undefined}
          aria-label={listening ? copy.capture.stopMic : copy.capture.mic}
          onClick={() => { speak().catch(report) }}
        >
          <Mic />
        </button>
      </form>
      <p className="visually-hidden" aria-live="polite">{said}</p>
    </div>
  )
}
