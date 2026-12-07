import { Check } from './icons.tsx'

type Props<T extends string | number> = {
  label: string
  options: readonly T[]
  names: Record<T, string>
  selected: T | null
  onPick: (option: T) => void
  /** Leaves focus where it is on a tap, so the capture field keeps the phone's keyboard open. */
  keepFocus?: boolean
}

/** A row of choices, one selected at most. */
export function Choices<T extends string | number>({ label, options, names, selected, onPick, keepFocus }: Props<T>) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option} type="button" className="choice" aria-pressed={option === selected}
          onMouseDown={keepFocus ? event => event.preventDefault() : undefined}
          onClick={() => onPick(option)}
        >
          {option === selected && <Check />}
          {names[option]}
        </button>
      ))}
    </div>
  )
}
