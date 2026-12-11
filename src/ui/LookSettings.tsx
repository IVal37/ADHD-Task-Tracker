import { useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from './saveNote.ts'
import { Choices } from './Choices.tsx'
import { Check } from './icons.tsx'
import type { Look, Theme } from './look.ts'
import { setLook, storedLook } from './theme.ts'
import { useLive } from './useLive.ts'

const words = copy.settingsScreen
const THEMES = ['system', 'day', 'dusk'] as const satisfies readonly Theme[]

/** Theme and lower contrast. They belong to this device, so they work signed out and offline. */
export function LookSettings() {
  const stored = useLive(storedLook)
  // The screen changes on the tap, not when the database answers (CLAUDE.md rule 3).
  const [picked, setPicked] = useState<Look | null>(null)
  const [saved, setSaved] = useState(false)
  const look = picked ?? stored
  if (!look) return null

  const change = (next: Look) => {
    setPicked(next)
    setLook(next).then(() => setSaved(true)).catch(couldntSave)
  }

  return (
    <section className="stack account" aria-labelledby="look-heading">
      <h2 id="look-heading" className="subhead">{words.theme}</h2>
      <Choices
        label={words.theme} options={THEMES} names={words.themes} selected={look.theme}
        onPick={theme => change({ ...look, theme })}
      />
      <label className="starter">
        <span className="box">
          <input type="checkbox" checked={look.lower} onChange={() => change({ ...look, lower: !look.lower })} />
          <Check />
        </span>
        <span>{words.lowerContrast}</span>
      </label>
      <p className="quiet small">{words.lowerContrastHint}</p>
      <p className="quiet small" role="status">{saved && words.saved}</p>
    </section>
  )
}
