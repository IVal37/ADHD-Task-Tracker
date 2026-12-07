// src/lib/guess.ts. Pure. A short keyword list. Fills gaps when a task is read; never stored.

export type Guess = { effort: 1 | 2 | 3; minutes: 5 | 20 | 60; hands_on: boolean }

const g = (effort: Guess['effort'], minutes: Guess['minutes'], hands_on: boolean): Guess => ({ effort, minutes, hands_on })

// Each word also matches with "s" or "es" on the end. "bills" is plural only, because Bill is a name.
const WORDS: Record<string, Guess> = {
  dish: g(1, 5, true), dishwasher: g(1, 5, true), trash: g(1, 5, true), garbage: g(1, 5, true),
  recycling: g(1, 5, true), med: g(1, 5, true), plant: g(1, 5, true), sweep: g(1, 5, true),
  laundry: g(1, 20, true), vacuum: g(1, 20, true), tidy: g(1, 20, true), shower: g(1, 20, true), walk: g(1, 20, true),
  text: g(1, 5, false), reply: g(1, 5, false), pay: g(1, 5, false), rent: g(1, 5, false),
  mop: g(2, 20, true), clean: g(2, 20, true), cook: g(2, 60, true), groceries: g(2, 60, true),
  email: g(2, 5, false), call: g(2, 5, false), appointment: g(2, 5, false), bills: g(2, 20, false),
  gym: g(3, 60, true), workout: g(3, 60, true),
  tax: g(3, 60, false), budget: g(3, 60, false), report: g(3, 60, false), study: g(3, 60, false),
  homework: g(3, 60, false),
}

/** Unknown words give {}. With several matches the most demanding wins, so a hard task never looks easy. */
export function guess(title: string): Partial<Guess> {
  const found = title.toLowerCase().split(/[^a-z]+/)
    .map(w => WORDS[w] ?? WORDS[w.replace(/s$/, '')] ?? WORDS[w.replace(/es$/, '')])
    .filter(Boolean)
    .sort((a, b) => b.effort - a.effort || b.minutes - a.minutes)
  return found.length ? { ...found[0] } : {}
}

type Estimates = { title: string; effort: number | null; minutes: number | null; hands_on: boolean | null }

/** A copy with empty estimates filled in. Anything the user set wins. */
export function withGuess<T extends Estimates>(task: T): T {
  const from = guess(task.title)
  return {
    ...task,
    effort: task.effort ?? from.effort ?? null,
    minutes: task.minutes ?? from.minutes ?? null,
    hands_on: task.hands_on ?? from.hands_on ?? null,
  }
}
