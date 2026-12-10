// Doing is its own address, so the phone's back button works as Stop here.

export function enterDoing(): void {
  window.location.hash = '#/doing'
  window.history.replaceState({ doing: true }, '')
}

let finished = false

/** Done was tapped: Now says so once, for a screen reader. */
export const markFinished = () => { finished = true }
export function takeFinished(): boolean {
  const was = finished
  finished = false
  return was
}

/** Goes back to the Now that started it. Opened any other way, it swaps itself for Now. */
export function leaveDoing(): void {
  if ((window.history.state as { doing?: boolean } | null)?.doing) window.history.back()
  else window.location.replace('#/now')
}
