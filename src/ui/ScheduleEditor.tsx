import { copy } from '../copy.ts'
import { anchoredRule } from '../lib/capture.ts'
import { GROUPS, type Group } from '../lib/repeatList.ts'
import type { Repeat } from '../lib/repeats.ts'
import type { Schedule } from '../lib/schedule.ts'
import { Choices } from './Choices.tsx'
import { MONDAY_FIRST } from './format.ts'

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
const DEFAULT_INTERVAL = 3

/** Works a change out from the rule as stored, so a tap the screen hasn't caught up with still counts. */
export type Change = (stored: Schedule) => Schedule | null

type Props = {
  rule: Repeat
  /** The rule as it was when the row opened. Choosing its kind again brings its days back. */
  first: Repeat
  today: string
  onChange: (change: Change) => void
}

const kindOf = (s: Schedule): Schedule => ({ freq: s.freq, weekdays: [], month_day: null, interval_days: null })

export function ScheduleEditor({ rule, first, today, onChange }: Props) {
  // Each change reads the stored rule, never the one on screen, which can be a tap behind.
  const pick = (freq: Group) => onChange(stored => {
    if (freq === stored.freq) return null
    if (freq === first.freq) {
      const { weekdays, month_day, interval_days } = first
      return { freq, weekdays, month_day, interval_days }
    }
    if (freq === 'interval') return { ...kindOf(stored), freq, interval_days: DEFAULT_INTERVAL }
    const { weekdays, month_day, interval_days } = anchoredRule(freq, today)
    return { freq, weekdays, month_day, interval_days }
  })

  const days = rule.weekdays.length ? rule.weekdays : EVERY_DAY
  const toggleDay = (day: number) => onChange(stored => {
    if (stored.freq !== 'daily') return null
    const had = stored.weekdays.length ? stored.weekdays : EVERY_DAY
    const next = had.includes(day) ? had.filter(d => d !== day) : [...had, day].sort()
    return next.length ? { ...kindOf(stored), weekdays: next.length === 7 ? [] : next } : null
  })
  const pickDay = (day: number) =>
    onChange(stored => (stored.freq === 'weekly' ? { ...kindOf(stored), weekdays: [day] } : null))
  const pickMonthDay = (n: number) =>
    onChange(stored => (stored.freq === 'monthly' ? { ...kindOf(stored), month_day: n } : null))

  const saveInterval = (input: HTMLInputElement) => {
    const n = Number(input.value)
    if (Number.isInteger(n) && n >= 2 && n <= 365) {
      onChange(stored => (stored.freq === 'interval' && n !== stored.interval_days
        ? { ...kindOf(stored), interval_days: n } : null))
    } else input.value = String(rule.interval_days)
  }

  return (
    <>
      <div className="stack">
        <span className="quiet small">{copy.repeats.howOften}</span>
        <Choices label={copy.repeats.howOften} options={GROUPS} names={copy.repeats.groups} selected={rule.freq} onPick={pick} />
      </div>
      {rule.freq === 'daily' && (
        <div className="stack">
          <span className="quiet small">{copy.repeats.whichDays}</span>
          <Choices label={copy.repeats.whichDays} options={MONDAY_FIRST} names={copy.rule.shortDays} selected={days} onPick={toggleDay} />
        </div>
      )}
      {rule.freq === 'weekly' && (
        <div className="stack">
          <span className="quiet small">{copy.repeats.whichDay}</span>
          <Choices
            label={copy.repeats.whichDay} options={MONDAY_FIRST} names={copy.rule.shortDays}
            selected={rule.weekdays[0] as (typeof MONDAY_FIRST)[number]}
            onPick={pickDay}
          />
        </div>
      )}
      {rule.freq === 'monthly' && (
        <div className="stack">
          <label className="stack">
            <span className="quiet small">{copy.repeats.dayOfMonth}</span>
            <select className="field" value={rule.month_day!} onChange={e => pickMonthDay(Number(e.target.value))}>
              {MONTH_DAYS.map(n => <option key={n} value={n}>{copy.rule.ordinal(n)}</option>)}
            </select>
          </label>
          {rule.month_day! >= 29 && <span className="quiet small">{copy.repeats.shortMonths}</span>}
        </div>
      )}
      {rule.freq === 'interval' && (
        <label className="stack">
          <span className="quiet small">{copy.repeats.everyDays}</span>
          <input
            className="field" type="number" inputMode="numeric" min={2} max={365}
            defaultValue={rule.interval_days!} enterKeyHint="done"
            onBlur={event => saveInterval(event.target)}
            onKeyDown={event => { if (event.key === 'Enter') saveInterval(event.currentTarget) }}
          />
        </label>
      )}
    </>
  )
}
