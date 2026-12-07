import { copy } from '../copy.ts'
import { SettingsLink } from '../ui/SettingsLink.tsx'

export function Repeats() {
  return (
    <main className="screen">
      <SettingsLink />
      <h1 className="visually-hidden">{copy.repeats.screenName}</h1>
      <p className="screen-body quiet">{copy.repeats.empty}</p>
    </main>
  )
}
