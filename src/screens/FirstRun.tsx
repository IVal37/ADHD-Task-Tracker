import { useEffect, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from '../ui/saveNote.ts'
import type { FirstRunStep } from '../data/local.ts'
import { accountState, canSync, report, syncAndRefresh } from '../data/session.ts'
import { createRepeat } from '../data/tasks.ts'
import { anchoredRule } from '../lib/capture.ts'
import { SignIn } from '../ui/Account.tsx'
import { Capture } from '../ui/Capture.tsx'
import { ruleText } from '../ui/format.ts'
import { Check } from '../ui/icons.tsx'
import { focusArrival } from '../ui/useArrival.ts'
import { useLive } from '../ui/useLive.ts'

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
  if (step === 'thought') return <Thought onStep={onStep} />
  return <Starters today={today} onDone={() => onStep('done')} />
}

/** Step 2, with a way in for someone who already has an account. */
function Thought({ onStep }: { onStep: (next: FirstRunStep) => void }) {
  const [mode, setMode] = useState<'thought' | 'sign-in' | 'bringing-in'>('thought')
  const state = useLive(accountState)
  // The tapped link is gone, so focus moves to the new heading.
  const moved = useRef(false)
  useEffect(() => {
    if (moved.current) focusArrival()
    moved.current = true
  }, [mode])

  const signedIn = (result: 'ok' | 'new') => {
    // A new account has nothing to bring in, so first run carries on here.
    if (result === 'new') return setMode('thought')
    setMode('bringing-in')
    // Lands on Now even if this sync fails: the next one fills it in.
    syncAndRefresh().catch(report).finally(() => onStep('done'))
  }

  if (mode !== 'thought') {
    return (
      <main className="screen first">
        <h1 className="task-name">{copy.firstRun.signInTitle}</h1>
        {mode === 'sign-in' ? (
          <>
            <div className="stack account"><SignIn onSignedIn={signedIn} /></div>
            <button type="button" className="link" onClick={() => setMode('thought')}>{copy.back}</button>
          </>
        ) : (
          <p role="status">{copy.firstRun.bringingIn}</p>
        )}
      </main>
    )
  }
  return (
    <main className="screen first">
      <h1 className="task-name">{copy.firstRun.thought}</h1>
      <Capture onSaved={() => onStep('repeats')} />
      <p className="between">
        <button type="button" className="link" onClick={() => onStep('repeats')}>{copy.firstRun.skip}</button>
        {canSync && state && !state.account && (
          <button type="button" className="link" onClick={() => setMode('sign-in')}>{copy.firstRun.signIn}</button>
        )}
      </p>
    </main>
  )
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

  if (!today) return <main className="screen first" aria-busy="true" />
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
              add().catch((error: unknown) => { adding.current = false; couldntSave(error) })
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
