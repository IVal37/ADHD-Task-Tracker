import { copy } from '../copy.ts'
import type { Route } from './useHashRoute.ts'

const tabs = ['now', 'list', 'repeats'] as const

export function Tabs({ route }: { route: Route }) {
  return (
    <nav className="tabs" aria-label={copy.tabsLabel}>
      {tabs.map(t => (
        <a key={t} href={`#/${t}`} aria-current={route === t ? 'page' : undefined}>
          {copy.tabs[t]}
        </a>
      ))}
    </nav>
  )
}
