// src/lib/checkin.ts. Pure. Answers last 3 hours or until the day turns over.

const THREE_HOURS = 3 * 60 * 60 * 1000

export function isCurrent(checkin: { at: string; day: string }, now: Date, today: string): boolean {
  return checkin.day === today && now.getTime() - Date.parse(checkin.at) < THREE_HOURS
}
