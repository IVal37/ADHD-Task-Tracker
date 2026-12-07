import { copy } from '../copy.ts'

export function Settings() {
  return (
    <main className="screen">
      <header className="screen-head">
        <a className="link quiet small" href="#/list">{copy.back}</a>
      </header>
      <div className="screen-body">
        <h1 className="heading">{copy.settings}</h1>
        <p className="quiet">{copy.settingsScreen.empty}</p>
      </div>
    </main>
  )
}
