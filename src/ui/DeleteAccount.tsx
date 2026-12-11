import { useEffect, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { accountState, deleteAccount } from '../data/session.ts'
import { useLive } from './useLive.ts'

const words = copy.account

/** The one thing in the app that asks first. */
export function DeleteAccount() {
  const state = useLive(accountState)
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [deleted, setDeleted] = useState(false)
  const said = useRef<HTMLParagraphElement>(null)
  // The open dialog goes with the account, so focus moves to the line that says it is gone.
  useEffect(() => { if (deleted) said.current?.focus() }, [deleted])

  const confirm = () => {
    setBusy(true)
    setNote('')
    deleteAccount()
      .then(result => {
        if (result !== 'done') return setNote(words.deleteUnreachable)
        dialog.current?.close()
        setDeleted(true)
      })
      .catch((error: unknown) => {
        console.error(error)
        setNote(words.deleteUnreachable)
      })
      .finally(() => setBusy(false))
  }

  return (
    <div className="stack">
      <p ref={said} role="status" tabIndex={-1}>{deleted && !state?.account && words.deleted}</p>
      {/* An ended session can't prove who is asking, so sign in again first. */}
      {state?.account && !state.needsSignIn && (
        <>
          <p>
            <button type="button" className="link" onClick={() => { setNote(''); dialog.current?.showModal() }}>
              {words.delete}
            </button>
          </p>
          <dialog ref={dialog} className="confirm" aria-labelledby="delete-title" aria-describedby="delete-body">
            <h2 id="delete-title" className="heading">{words.deleteTitle}</h2>
            <p id="delete-body">{words.deleteBody}</p>
            <p className="small" role="status">{note}</p>
            <p className="between">
              <button type="button" className="plain" onClick={() => dialog.current?.close()}>{words.cancel}</button>
              <button type="button" className="link" disabled={busy} onClick={confirm}>{words.delete}</button>
            </p>
          </dialog>
        </>
      )}
    </div>
  )
}
