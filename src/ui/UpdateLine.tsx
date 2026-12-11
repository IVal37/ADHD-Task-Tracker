import { copy } from '../copy.ts'
import { update, useUpdateReady } from './update.ts'

/** One quiet line on List, Repeats and Settings. Never on Now, Doing or first run, and never lit. */
export function UpdateLine() {
  const ready = useUpdateReady()
  return (
    // Always there, so a screen reader hears it appear.
    <div role="status" className="update-line">
      {ready && (
        <p className="between">
          <span className="quiet small">{copy.update.ready}</span>
          <button
            type="button" className="link small"
            onClick={() => { update().catch((error: unknown) => console.error(error)) }}
          >
            {copy.update.button}
          </button>
        </p>
      )}
    </div>
  )
}
