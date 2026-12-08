import { Now } from './screens/Now.tsx'
import { List } from './screens/List.tsx'
import { Repeats } from './screens/Repeats.tsx'
import { Settings } from './screens/Settings.tsx'
import { Tabs } from './ui/Tabs.tsx'
import { useHashRoute } from './ui/useHashRoute.ts'
import { useRefresh } from './ui/useRefresh.ts'

const screens = { now: Now, list: List, repeats: Repeats, settings: Settings }

export function App() {
  const route = useHashRoute()
  const Screen = screens[route]
  useRefresh()
  return (
    <div className="app">
      <Screen />
      {/* Phase 2 puts the capture bar here, above the tabs. */}
      <Tabs route={route} />
    </div>
  )
}
