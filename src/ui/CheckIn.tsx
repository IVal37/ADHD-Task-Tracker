import { useEffect, useId, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from './saveNote.ts'
import { saveCheckin } from '../data/checkins.ts'
import type { CheckIn as Answers } from '../lib/suggest.ts'

// A write that didn't go through says so, in the one shared line.
const report = couldntSave
const ASSUMED: Answers = { energy: 2, mood: 'fine', minutes: 20 }

type Props = { today: string; onAnswered: () => void }

/** Three taps, one question at a time. Each tap moves on. */
export function CheckIn({ today, onAnswered }: Props) {
  const [energy, setEnergy] = useState<Answers['energy']>()
  const [mood, setMood] = useState<Answers['mood']>()
  const question = useRef<HTMLHeadingElement>(null)
  const id = useId()
  const step = energy === undefined ? 'energy' : mood === undefined ? 'mood' : 'minutes'
  // The button that was tapped is gone, so focus moves to the next question.
  useEffect(() => { if (step !== 'energy') question.current?.focus() }, [step])

  const save = (answers: Answers) => {
    onAnswered()
    saveCheckin(answers, today).catch(report)
  }
  const option = (key: string | number, name: string, onClick: () => void) =>
    <button key={key} type="button" className="answer" onClick={onClick}>{name}</button>

  return (
    <>
      <h2 ref={question} id={id} className="task-name" tabIndex={-1}>{copy.now.questions[step]}</h2>
      <div className="answers" role="group" aria-labelledby={id}>
        {step === 'energy' && ([1, 2, 3] as const).map(v => option(v, copy.now.energies[v], () => setEnergy(v)))}
        {step === 'mood' && (['low', 'stressed', 'scattered', 'fine'] as const).map(v => option(v, copy.now.moods[v], () => setMood(v)))}
        {step === 'minutes' && ([5, 20, 60] as const).map(v =>
          option(v, copy.list.times[v], () => save({ energy: energy!, mood: mood!, minutes: v })))}
      </div>
      <button type="button" className="link" onClick={() => save(ASSUMED)}>{copy.now.justPick}</button>
    </>
  )
}
