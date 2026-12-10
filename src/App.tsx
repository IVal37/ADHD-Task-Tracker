import { useEffect, useState, type ComponentType } from 'react'
import { Doing } from './screens/Doing.tsx'
import { FirstRun } from './screens/FirstRun.tsx'
import { Now } from './screens/Now.tsx'
import { List } from './screens/List.tsx'
import { Repeats } from './screens/Repeats.tsx'
import { Settings } from './screens/Settings.tsx'
import { Capture } from './ui/Capture.tsx'
import { SaveNote } from './ui/Problems.tsx'
import { clearSaveNote } from './ui/saveNote.ts'
import { Tabs } from './ui/Tabs.tsx'
import { useArrival } from './ui/useArrival.ts'
import { copy } from './copy.ts'
import { useFirstRun } from './ui/useFirstRun.ts'
import { useHashRoute, type Route } from './ui/useHashRoute.ts'
import { useRefresh } from './ui/useRefresh.ts'

const screens: Record<Exclude<Route, 'doing'>, ComponentType<{ today: string; dim: boolean }>> = {
  now: Now, list: List, repeats: Repeats, settings: Settings,
}

export function App() {
  const route = useHashRoute()
  const today = useRefresh()
  // True while Add is lit, so the screen behind it steps back.
  const [typing, setTyping] = useState(false)
  const [step, setStep] = useFirstRun()
  const Screen = route === 'doing' ? null : screens[route]
  const names = { now: copy.now.screenName, list: copy.list.screenName, repeats: copy.repeats.screenName,
    settings: copy.settings, doing: copy.doing.screenName }
  const where = step && step !== 'done' ? `first-${step}` : route
  useArrival(where, step && step !== 'done' ? copy.appName : copy.pageTitle(names[route]))
  useEffect(clearSaveNote, [where])
  if (!step) return null
  if (step !== 'done') {
    return (
      <div className="app">
        <FirstRun step={step} today={today} onStep={setStep} />
        <SaveNote />
      </div>
    )
  }
  return (
    <div className="app">
      {Screen ? <Screen today={today} dim={typing} /> : <Doing />}
      <SaveNote />
      {/* Hidden on Doing, not removed, so a half-typed thought is still there afterwards. */}
      <footer className="foot" hidden={!Screen}>
        <Capture onTyping={setTyping} />
        <Tabs route={route} />
      </footer>
    </div>
  )
}
