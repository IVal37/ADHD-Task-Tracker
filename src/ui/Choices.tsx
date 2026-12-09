import { Check } from './icons.tsx'

type Props<T extends string | number> = {
  label: string
  options: readonly T[]
  names: Record<T, string>
  /** One option, none, or several for a group of toggles. */
  selected: T | readonly T[] | null
  onPick: (option: T) => void
  /** Leaves focus where it is on a tap, so the capture field keeps the phone's keyboard open. */
  keepFocus?: boolean
}

/** A row of choices. */
export function Choices<T extends string | number>({ label, options, names, selected, onPick, keepFocus }: Props<T>) {
  const on = (option: T) => (Array.isArray(selected) ? selected.includes(option) : option === selected)
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option} type="button" className="choice" aria-pressed={on(option)}
          onMouseDown={keepFocus ? event => event.preventDefault() : undefined}
          onClick={() => onPick(option)}
        >
          {on(option) && <Check />}
          {names[option]}
        </button>
      ))}
    </div>
  )
}
