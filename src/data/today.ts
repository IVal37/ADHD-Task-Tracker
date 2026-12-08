// The one place a Date becomes a day. Everything else passes day strings around.
import { localDay } from '../lib/repeats.ts'
import { getSetting } from './settings.ts'

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export async function today(now: Date = new Date()): Promise<string> {
  return localDay(now, deviceTimeZone(), await getSetting('day_start_hour'))
}
