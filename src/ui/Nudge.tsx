import { useCallback, useEffect, useState } from 'react'
import { copy } from '../copy.ts'
import { canNudge, nudgeReach, nudgesBlocked, turnOn } from '../data/push.ts'
import { accountState } from '../data/session.ts'
import { getSetting, setSetting } from '../data/settings.ts'
import { inIphoneTab } from './platform.ts'
import { useLive } from './useLive.ts'
import { useReturns } from './useReturns.ts'

const words = copy.nudge
const report = (error: unknown) => console.error(error)
const stored = async () => ({ at: await getSetting('nudge_at') })

const DEFAULT = '09:00:00'
// Every half hour, written as the server returns a time.
const TIMES = Array.from({ length: 48 }, (_, n) => `${String(Math.floor(n / 2)).padStart(2, '0')}:${n % 2 ? '30' : '00'}:00`)

const label = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return words.time(h, m)
}

function TimeSelect({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  return (
    <label className="stack">
      <span>{words.when}</span>
      <select className="field" value={value} onChange={event => onChange(event.target.value)}>
        {(TIMES.includes(value) ? TIMES : [value, ...TIMES]).map(t => <option key={t} value={t}>{label(t)}</option>)}
      </select>
    </label>
  )
}

function Controls({ at }: { at: string | null }) {
  const [reach, setReach] = useState<Awaited<ReturnType<typeof nudgeReach>>>()
  const [picked, setPicked] = useState(DEFAULT)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // Permission can change in the phone's settings while the app is away.
  const returns = useReturns()
  const look = useCallback(() => {
    nudgeReach().then(setReach).catch((error: unknown) => {
      report(error)
      setReach('nowhere')
    })
  }, [])
  useEffect(look, [look, at, returns])

  // Off needs nothing from the server, so only a set time waits to hear who it reaches.
  if (at && reach === undefined) return null
  const time = at ?? picked
  const choose = (next: string) => {
    if (at) setSetting('nudge_at', next).catch(report)
    else setPicked(next)
  }
  const on = () => {
    setBusy(true)
    setNote('')
    turnOn(time)
      .then(result => {
        if (result === 'failed') setNote(copy.account.unreachable)
        look()
      })
      .catch(report)
      .finally(() => setBusy(false))
  }
  const turnOff = at && (
    <button type="button" className="link" onClick={() => { setSetting('nudge_at', null).catch(report) }}>
      {words.turnOff}
    </button>
  )
  const blocked = nudgesBlocked()
  const running = !!at && reach !== 'nowhere'

  return (
    <>
      {!blocked && <TimeSelect value={time} onChange={choose} />}
      {blocked && <p>{words.blocked}</p>}
      {running && reach === 'elsewhere' && <p>{words.elsewhere}</p>}
      <p className="between">
        {!blocked && !(running && reach === 'here') && (
          <button type="button" className="plain" disabled={busy} onClick={on}>
            {running ? words.hereToo : words.turnOn}
          </button>
        )}
        {turnOff}
      </p>
      <p className="small" role="status">{note}</p>
    </>
  )
}

/** The daily nudge. Hidden where it can't work: an iPhone only takes pushes from the home screen. */
export function Nudge() {
  const account = useLive(accountState)
  const setting = useLive(stored)
  if (!canNudge() || inIphoneTab() || !account || !setting) return null
  return (
    <section className="stack account" aria-labelledby="nudge-heading">
      <h2 id="nudge-heading" className="subhead">{words.heading}</h2>
      {account.account && !account.needsSignIn ? (
        <>
          <p className="quiet small">{words.why}</p>
          <Controls at={setting.at} />
        </>
      ) : (
        <p className="quiet small">{words.signIn}</p>
      )}
    </section>
  )
}
