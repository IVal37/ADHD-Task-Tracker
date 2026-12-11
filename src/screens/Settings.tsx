import { useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from '../ui/saveNote.ts'
import { UpdateLine } from '../ui/UpdateLine.tsx'
import { canSync } from '../data/session.ts'
import { getSetting } from '../data/settings.ts'
import { setDayStart } from '../data/today.ts'
import { AboutLinks } from '../ui/AboutLinks.tsx'
import { Account } from '../ui/Account.tsx'
import { BetaCounts } from '../ui/BetaCounts.tsx'
import { DeleteAccount } from '../ui/DeleteAccount.tsx'
import { ExportData } from '../ui/ExportData.tsx'
import { LookSettings } from '../ui/LookSettings.tsx'
import { Nudge } from '../ui/Nudge.tsx'
import { useLive } from '../ui/useLive.ts'

const HOURS = Array.from({ length: 13 }, (_, hour) => hour) // matches the SQL check
const storedHour = () => getSetting('day_start_hour')

export function Settings({ today }: { today: string }) {
  const hour = useLive(storedHour)
  const [saved, setSaved] = useState(false)

  const change = (value: number) => {
    setDayStart(value).then(() => setSaved(true)).catch(couldntSave)
  }

  return (
    <main className="screen">
      <header className="screen-head">
        <a className="link quiet small" href="#/list">{copy.back}</a>
      </header>
      <div className="screen-body">
        <div className="editor settings">
          <div className="stack">
            <h1 className="heading">{copy.settings}</h1>
            <UpdateLine />
          </div>
          {canSync && <Account />}
          {hour !== undefined && (
            <div className="stack">
              <label className="stack">
                <span>{copy.settingsScreen.dayStart}</span>
                <select className="field" value={hour} onChange={event => change(Number(event.target.value))}>
                  {HOURS.map(h => <option key={h} value={h}>{copy.settingsScreen.hour(h)}</option>)}
                </select>
              </label>
              <p className="quiet small">{copy.settingsScreen.dayStartHint}</p>
              <p className="quiet small" role="status">{saved && copy.settingsScreen.saved}</p>
            </div>
          )}
          {canSync && <Nudge />}
          <LookSettings />
          {canSync && <BetaCounts />}
          <ExportData today={today} />
          {canSync && <DeleteAccount />}
          <AboutLinks />
        </div>
      </div>
    </main>
  )
}
