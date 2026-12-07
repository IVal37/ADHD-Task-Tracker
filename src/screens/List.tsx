import { copy } from '../copy.ts'
import { SettingsLink } from '../ui/SettingsLink.tsx'

export function List() {
  return (
    <main className="screen">
      <SettingsLink />
      <h1 className="visually-hidden">{copy.list.screenName}</h1>
      <p className="screen-body quiet">{copy.list.empty}</p>
    </main>
  )
}
