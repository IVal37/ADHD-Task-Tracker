import { useRef, useState } from 'react'
import { copy } from '../copy.ts'
import type { FirstRunStep } from '../data/local.ts'
import { createRepeat } from '../data/tasks.ts'
import { anchoredRule } from '../lib/capture.ts'
import { Capture } from '../ui/Capture.tsx'
import { ruleText } from '../ui/format.ts'
import { Check } from '../ui/icons.tsx'

const STARTERS = [
  ['meds', 'daily'], ['dishes', 'daily'], ['trash', 'weekly'], ['laundry', 'weekly'], ['bills', 'monthly'],
] as const
type Starter = (typeof STARTERS)[number][0]

type Props = { step: Exclude<FirstRunStep, 'done'>; today: string; onStep: (next: FirstRunStep) => void }

/** At most three screens, then Now. No tour, no account. */
export function FirstRun({ step, today, onStep }: Props) {
  if (step === 'install') {
    return (
      <main className="screen first">
        <h1 className="heading">{copy.firstRun.installTitle}</h1>
        <p>{copy.firstRun.installWhy}</p>
        <ol className="steps">
          {copy.firstRun.installSteps.map(line => <li key={line}>{line}</li>)}
        </ol>
        <button type="button" className="link" onClick={() => onStep('thought')}>{copy.firstRun.continueInBrowser}</button>
        <p className="quiet small">{copy.firstRun.sevenDays}</p>
      </main>
    )
  }
  if (step === 'thought') {
    return (
      <main className="screen first">
        <h1 className="task-name">{copy.firstRun.thought}</h1>
        <Capture onSaved={() => onStep('repeats')} />
        <button type="button" className="link" onClick={() => onStep('repeats')}>{copy.firstRun.skip}</button>
      </main>
    )
  }
  return <Starters today={today} onDone={() => onStep('done')} />
}

function Starters({ today, onDone }: { today: string; onDone: () => void }) {
  const [ticked, setTicked] = useState<Starter[]>([])
  const adding = useRef(false)

  const add = async () => {
    for (const [key, kind] of STARTERS) {
      if (ticked.includes(key)) await createRepeat({ ...anchoredRule(kind, today), title: copy.firstRun.starters[key] }, today)
    }
    onDone()
  }

  if (!today) return <main className="screen first" />
  return (
    <main className="screen first">
      <h1 className="task-name">{copy.firstRun.comeBack}</h1>
      <ul>
        {STARTERS.map(([key, kind]) => (
          <li key={key}>
            <label className="starter">
              <span className="box">
                <input
                  type="checkbox" checked={ticked.includes(key)}
                  onChange={() => setTicked(ticked.includes(key) ? ticked.filter(k => k !== key) : [...ticked, key])}
                />
                <Check />
              </span>
              <span className="task-title">{copy.firstRun.starters[key]}</span>
              <span className="quiet small">{ruleText(anchoredRule(kind, today))}</span>
            </label>
          </li>
        ))}
      </ul>
      {/* The space is held, so the rows don't move under the next tap. */}
      <div className="first-action">
        {ticked.length > 0 && (
          <button
            type="button" className="lit-button"
            onClick={() => {
              if (adding.current) return
              adding.current = true
              add().catch((error: unknown) => { adding.current = false; console.error(error) })
            }}
          >
            {copy.firstRun.addThese}
          </button>
        )}
      </div>
      <button type="button" className="link" onClick={onDone}>{copy.firstRun.skip}</button>
    </main>
  )
}
