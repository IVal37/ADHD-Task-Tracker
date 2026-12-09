// Everything List reads, in one query, so a live subscription redraws it after any write.
import { db } from './db.ts'
import { getLocal } from './local.ts'
import { dayStartHour as startHour } from './today.ts'

export async function loadList() {
  const [tasks, repeats, folded, dayStartHour] = await Promise.all([
    db.tasks.toArray(), db.repeats.toArray(), getLocal('folded'), startHour(),
  ])
  return { tasks, repeats, folded, dayStartHour }
}
