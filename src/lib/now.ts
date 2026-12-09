// src/lib/now.ts. Pure. Which state Now is in, and what each state shows (SPEC 3.5).
import { withGuess } from './guess.ts'
import { addDays } from './repeats.ts'
import { suggest, type CheckIn, type Pick as Picked, type Task } from './suggest.ts'

export type NowTask = Task & { deleted_at: string | null; done_at: string | null; first_step: string | null }

/** The check-in, plus what has happened since. `offered` means the avoid offer has been used. */
export type Session = CheckIn & { passed: string[]; avoid_since: string | null; offered: boolean }

export type View<T extends NowTask> =
  | { kind: 'rest'; due: T[] }
  | { kind: 'empty' }
  | { kind: 'allHidden' }
  | { kind: 'checkin' }
  | { kind: 'everything' | 'picks'; picks: (Picked & { task: T })[]; dueToday: T[]; avoiding: T | undefined }

export const OFFER_AFTER = 2

const isOpen = (t: NowTask) => t.status === 'open' && !t.deleted_at
const isShown = (t: NowTask, today: string) => !t.hidden_until || t.hidden_until <= today

// Due date, then important, then oldest. No date sorts last.
const byDue = (a: NowTask, b: NowTask) =>
  (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') || Number(b.important) - Number(a.important)
  || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

const shownTasks = <T extends NowTask>(tasks: T[], today: string) =>
  tasks.filter(t => isOpen(t) && isShown(t, today)).map(withGuess)

export function nowView<T extends NowTask>(
  tasks: T[], session: Session | undefined, restOn: string | null, today: string,
): View<T> {
  const shown = shownTasks(tasks, today)
  if (restOn === today) return { kind: 'rest', due: shown.filter(t => t.due_on && t.due_on <= today).sort(byDue) }
  if (!shown.length) return { kind: tasks.some(isOpen) ? 'allHidden' : 'empty' }
  if (!session) return { kind: 'checkin' }
  const result = suggest(shown, session, today, new Set(session.passed))
  return {
    kind: result.picks.length ? 'picks' : 'everything',
    picks: result.picks as (Picked & { task: T })[],
    dueToday: result.dueToday as T[],
    avoiding: result.avoiding as T | undefined,
  }
}

/** What "Avoiding something?" lists: open tasks, important ones first. */
export const avoidChoices = <T extends NowTask>(tasks: T[], today: string): T[] =>
  shownTasks(tasks, today).sort((a, b) => Number(b.important) - Number(a.important) || byDue(a, b))

/** Whether the quiet line should become the offer: two things finished since avoiding, and not used yet. */
export function offerReady(tasks: NowTask[], session: Session): boolean {
  if (!session.avoiding || !session.avoid_since || session.offered) return false
  const since = session.avoid_since
  const finished = tasks.filter(t =>
    t.status === 'done' && !t.deleted_at && t.id !== session.avoiding && !!t.done_at && t.done_at >= since)
  return finished.length >= OFFER_AFTER
}

/** Said from the start, so a deadline is never a surprise. A past date reads as today. */
export function avoidDue(task: Pick<Task, 'due_on'>, today: string): 'today' | 'tomorrow' | null {
  if (!task.due_on) return null
  if (task.due_on <= today) return 'today'
  return task.due_on === addDays(today, 1) ? 'tomorrow' : null
}

/** How long the Doing bar runs for a task. */
export const doingMinutes = (task: Pick<Task, 'minutes'>, justStart = false): number =>
  justStart ? 5 : task.minutes ?? 20
