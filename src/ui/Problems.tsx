import { Component, type ReactNode } from 'react'
import { copy } from '../copy.ts'
import { useSaveNote } from './saveNote.ts'

/** The shared line for a save that didn't go through. Always there, so a screen reader hears it. */
export function SaveNote() {
  const note = useSaveNote()
  return <p className="save-note small" role="status">{note}</p>
}

/** The browser won't let the app keep anything, as in some private windows. */
export function StorageBlocked() {
  return (
    <div className="app">
      <main className="screen problem">
        <h1 className="heading">{copy.errors.storageTitle}</h1>
        <p>{copy.errors.storageHow}</p>
      </main>
    </div>
  )
}

/** A screen that broke while drawing. Tasks are untouched; a reload usually brings it back. */
export class CrashScreen extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <div className="app">
        <main className="screen problem">
          <h1 className="heading">{copy.errors.crashTitle}</h1>
          <p>{copy.errors.crashHow}</p>
          <p><button type="button" className="plain" onClick={() => window.location.reload()}>{copy.errors.reload}</button></p>
        </main>
      </div>
    )
  }
}
