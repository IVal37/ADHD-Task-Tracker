import { useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from './saveNote.ts'
import { setCountsOff } from '../data/counts.ts'
import { getLocal } from '../data/local.ts'
import { Check } from './icons.tsx'
import { useLive } from './useLive.ts'

const words = copy.counts
const storedOff = () => getLocal('counts_off')

/** The off switch for beta counts. On by default; testers are told. */
export function BetaCounts() {
  const stored = useLive(storedOff)
  // The box changes on the tap, not when the database answers.
  const [picked, setPicked] = useState<boolean | null>(null)
  const off = picked ?? stored
  if (off === undefined) return null
  const toggle = () => {
    setPicked(!off)
    setCountsOff(!off).catch(couldntSave)
  }
  return (
    <section className="stack account" aria-labelledby="counts-heading">
      <h2 id="counts-heading" className="subhead">{words.heading}</h2>
      <label className="starter">
        <span className="box">
          <input type="checkbox" checked={!off} onChange={toggle} aria-describedby="counts-hint" />
          <Check />
        </span>
        <span>{words.label}</span>
      </label>
      <p id="counts-hint" className="quiet small">{words.hint}</p>
      <p><a className="link quiet small" href={`${import.meta.env.BASE_URL}privacy/`}>{words.privacy}</a></p>
    </section>
  )
}
