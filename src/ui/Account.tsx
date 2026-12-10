import { useState, type FormEvent } from 'react'
import { copy } from '../copy.ts'
import { accountState, sendCode, signInWithCode, signOut } from '../data/session.ts'
import { useLive } from './useLive.ts'
import { useOnline } from './useOnline.ts'

const report = (error: unknown) => console.error(error)
const words = copy.account

type SignInProps = {
  /** Fixed when this device already belongs to an account. */
  email?: string
  /** `'new'` is an account with no tasks or repeats yet. */
  onSignedIn?: (result: 'ok' | 'new') => void
}

/** Email, then the code from it. First run uses it too. */
export function SignIn({ email: fixed, onSignedIn }: SignInProps) {
  const [email, setEmail] = useState(fixed ?? '')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const address = email.trim().toLowerCase()
  const run = (work: () => Promise<void>) => (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setNote('')
    work().catch((error: unknown) => {
      report(error)
      setNote(words.unreachable)
    }).finally(() => setBusy(false))
  }
  const send = run(async () => {
    const result = await sendCode(address)
    if (result === 'sent') setSent(true)
    else setNote(words[result])
  })
  const verify = run(async () => {
    const result = await signInWithCode(address, code)
    if (result === 'ok' || result === 'new') onSignedIn?.(result)
    else if (result === 'wrong') setNote(words.wrongCode)
    else if (result === 'other-account') setNote(words.otherAccount)
    else if (result === 'unreachable') setNote(words.unreachable)
  })

  return (
    <>
      {sent ? (
        <form className="stack" onSubmit={verify}>
          <p>{words.codeSent(address)}</p>
          <label className="stack">
            <span>{words.code}</span>
            <input
              className="field" type="text" inputMode="numeric" autoComplete="one-time-code" required
              pattern="[0-9]{6,10}" maxLength={10} value={code} autoFocus
              onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </label>
          <p className="between">
            <button type="submit" className="plain" disabled={busy}>{words.signIn}</button>
            <button type="button" className="link" onClick={() => { setSent(false); setCode(''); setNote('') }}>
              {words.otherEmail}
            </button>
          </p>
        </form>
      ) : (
        <form className="stack" onSubmit={send}>
          <label className="stack">
            <span>{words.email}</span>
            <input
              className="field" type="email" autoComplete="email" required value={email} readOnly={!!fixed}
              onChange={event => setEmail(event.target.value)}
            />
          </label>
          <p><button type="submit" className="plain" disabled={busy}>{words.sendCode}</button></p>
        </form>
      )}
      {/* Always there, so a screen reader hears it change. */}
      <p className="small" role="status">{note}</p>
    </>
  )
}

/** If something hasn't synced, says so first, in place. */
function SignOut() {
  const [warned, setWarned] = useState(false)
  const [busy, setBusy] = useState(false)
  const leave = (anyway: boolean) => {
    setBusy(true)
    signOut(anyway)
      .then(result => setWarned(result === 'waiting'))
      .catch(report)
      .finally(() => setBusy(false))
  }
  return (
    <div className="stack">
      <p className={warned ? undefined : 'quiet small'} role="status">
        {warned ? words.signOutWaiting : words.signOutHint}
      </p>
      <p className="between">
        {warned ? (
          <>
            <button type="button" className="plain" onClick={() => setWarned(false)}>{words.staySignedIn}</button>
            <button type="button" className="link" disabled={busy} onClick={() => leave(true)}>
              {words.signOutAnyway}
            </button>
          </>
        ) : (
          <button type="button" className="plain" disabled={busy} onClick={() => leave(false)}>{words.signOut}</button>
        )}
      </p>
    </div>
  )
}

export function Account() {
  const state = useLive(accountState)
  const online = useOnline()
  if (!state) return null
  const { account, needsSignIn, waiting } = state
  return (
    <section className="stack account" aria-labelledby="account-heading">
      <h2 id="account-heading" className="subhead">{words.heading}</h2>
      {!account ? (
        <>
          <p className="quiet small">{words.why}</p>
          <SignIn />
        </>
      ) : (
        <>
          <p>{words.signedInAs(account.email)}</p>
          {needsSignIn ? (
            <>
              <p>{words.again}</p>
              <SignIn email={account.email} />
            </>
          ) : (
            <p className="quiet small">{!online ? words.offline : waiting ? words.waiting : words.synced}</p>
          )}
          <SignOut />
        </>
      )}
    </section>
  )
}
