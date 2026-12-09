import { useState, type ComponentType } from 'react'
import { Doing } from './screens/Doing.tsx'
import { Now } from './screens/Now.tsx'
import { List } from './screens/List.tsx'
import { Repeats } from './screens/Repeats.tsx'
import { Settings } from './screens/Settings.tsx'
import { Capture } from './ui/Capture.tsx'
import { Tabs } from './ui/Tabs.tsx'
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
  const Screen = route === 'doing' ? null : screens[route]
  return (
    <div className="app">
      {Screen ? <Screen today={today} dim={typing} /> : <Doing />}
      {/* Hidden on Doing, not removed, so a half-typed thought is still there afterwards. */}
      <footer className="foot" hidden={!Screen}>
        <Capture onTyping={setTyping} />
        <Tabs route={route} />
      </footer>
    </div>
  )
}
