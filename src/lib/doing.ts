// src/lib/doing.ts. Pure. The Doing bar moves one step a minute and stops when full.

export function barSteps(startedAt: string, nowMs: number, minutes: number): number {
  const elapsed = Math.floor((nowMs - Date.parse(startedAt)) / 60_000)
  return Math.min(minutes, Math.max(0, elapsed))
}
