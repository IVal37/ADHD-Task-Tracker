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

type Props = {
  rule: Repeat
  /** The rule as it was when the row opened. Choosing its kind again brings its days back. */
  first: Repeat
  today: string
  onChange: (next: Schedule) => void
}

export function ScheduleEditor({ rule, first, today, onChange }: Props) {
  const base: Schedule = { freq: rule.freq, weekdays: [], month_day: null, interval_days: null }

  const pick = (freq: Group) => {
    if (freq === rule.freq) return
    if (freq === first.freq) {
      const { weekdays, month_day, interval_days } = first
      onChange({ freq, weekdays, month_day, interval_days })
    } else if (freq === 'interval') {
      onChange({ ...base, freq, interval_days: DEFAULT_INTERVAL })
    } else {
      const { weekdays, month_day, interval_days } = anchoredRule(freq, today)
      onChange({ freq, weekdays, month_day, interval_days })
    }
  }

  const days = rule.weekdays.length ? rule.weekdays : EVERY_DAY
  const toggleDay = (day: number) => {
    const next = days.includes(day) ? days.filter(d => d !== day) : [...days, day].sort()
    if (next.length) onChange({ ...base, weekdays: next.length === 7 ? [] : next })
  }

  const saveInterval = (input: HTMLInputElement) => {
    const n = Number(input.value)
    if (Number.isInteger(n) && n >= 2 && n <= 365) {
      if (n !== rule.interval_days) onChange({ ...base, interval_days: n })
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
            onPick={day => onChange({ ...base, weekdays: [day] })}
          />
        </div>
      )}
      {rule.freq === 'monthly' && (
        <div className="stack">
          <label className="stack">
            <span className="quiet small">{copy.repeats.dayOfMonth}</span>
            <select className="field" value={rule.month_day!} onChange={e => onChange({ ...base, month_day: Number(e.target.value) })}>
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
            key={rule.interval_days} className="field" type="number" inputMode="numeric" min={2} max={365}
            defaultValue={rule.interval_days!} enterKeyHint="done"
            onBlur={event => saveInterval(event.target)}
            onKeyDown={event => { if (event.key === 'Enter') saveInterval(event.currentTarget) }}
          />
        </label>
      )}
    </>
  )
}
