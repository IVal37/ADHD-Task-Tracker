import { db } from './db.ts'
import { getLocal, type FirstRunStep } from './local.ts'

/** Where first run stands. A device that already holds tasks or repeats has no first run. */
export async function firstRunStep(iphoneTab: boolean): Promise<FirstRunStep> {
  const stored = await getLocal('first_run')
  if (stored) return stored
  const [tasks, repeats] = await Promise.all([db.tasks.count(), db.repeats.count()])
  if (tasks || repeats) return 'done'
  return iphoneTab ? 'install' : 'thought'
}
