import { copy } from '../copy.ts'

/** Settings is a text link at the top of List and Repeats. */
export function SettingsLink() {
  return (
    <header className="screen-head">
      <a className="link quiet small" href="#/settings">{copy.settings}</a>
    </header>
  )
}
