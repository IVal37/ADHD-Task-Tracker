import { useEffect, useRef, type ReactNode } from 'react'
import { copy } from '../copy.ts'
import type { RepeatRow } from '../data/types.ts'
import { ruleText } from './format.ts'
import { useKeepFocus } from './useKeepFocus.ts'
import { useLinger } from './useLinger.ts'

const UNDO_MS = 4000

type Props = {
  rule: RepeatRow
  open: boolean
  deleted: boolean
  onToggle: () => void
  onUndo: () => void
  onGone: () => void
  children: ReactNode
}

export function RepeatItem({ rule, open, deleted, onToggle, onUndo, onGone, children }: Props) {
  const linger = useLinger(UNDO_MS, deleted ? onGone : undefined)
  const undo = useRef<HTMLButtonElement>(null)
  const row = useRef<HTMLLIElement>(null)
  useKeepFocus(row)
  // The Delete button is gone, so focus moves to Undo.
  useEffect(() => { if (deleted) undo.current?.focus() }, [deleted])
  // A row opened low on the screen would put its fields behind the capture bar.
  useEffect(() => { if (open) row.current?.scrollIntoView({ block: 'nearest' }) }, [open])
  const text = ruleText(rule)

  return (
    <li ref={row} {...linger}>
      {deleted ? (
        <div className="deleted">
          <span className="quiet">{rule.title}</span>
          <button ref={undo} type="button" className="link" onClick={onUndo}>{copy.undo}</button>
        </div>
      ) : (
        <button type="button" className="rule-row" aria-expanded={open} onClick={onToggle}>
          <span>{rule.title}</span>
          <span className="quiet small">{rule.paused ? copy.repeats.paused(text) : text}</span>
        </button>
      )}
      {children}
    </li>
  )
}
