import { copy } from '../copy.ts'

export function Now() {
  return (
    <main className="screen">
      <h1 className="visually-hidden">{copy.now.screenName}</h1>
      <p className="screen-body">{copy.now.empty}</p>
    </main>
  )
}
