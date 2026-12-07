import type { ComponentType } from 'react'
import { Now } from './screens/Now.tsx'
import { List } from './screens/List.tsx'
import { Repeats } from './screens/Repeats.tsx'
import { Settings } from './screens/Settings.tsx'
import { Capture } from './ui/Capture.tsx'
import { Tabs } from './ui/Tabs.tsx'
import { useHashRoute, type Route } from './ui/useHashRoute.ts'
import { useRefresh } from './ui/useRefresh.ts'

const screens: Record<Route, ComponentType<{ today: string }>> = {
  now: Now, list: List, repeats: Repeats, settings: Settings,
}

export function App() {
  const route = useHashRoute()
  const Screen = screens[route]
  const today = useRefresh()
  return (
    <div className="app">
      <Screen today={today} />
      <footer className="foot">
        <Capture />
        <Tabs route={route} />
      </footer>
    </div>
  )
}
