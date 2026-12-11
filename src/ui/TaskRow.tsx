import { useEffect, useRef, type ReactNode } from 'react'
import { copy } from '../copy.ts'
import type { TaskRow as Task } from '../data/types.ts'
import { rowWhen } from '../lib/when.ts'
import { whenText } from './format.ts'
import { Check } from './icons.tsx'
import { useKeepFocus } from './useKeepFocus.ts'
import { useLinger } from './useLinger.ts'

const UNDO_MS = 4000

/** A row that has just left the list, while Undo is still offered. */
export type Leaving = { why: 'done' | 'passed' | 'repeats'; undo: () => Promise<unknown> }

type Props = {
  task: Task
  today: string
  open: boolean
  leaving: Leaving | undefined
  onDone: () => void
  onUndo: () => void
  onGone: () => void
  onToggle: () => void
  children: ReactNode
}

export function TaskRow({ task, today, open, leaving, onDone, onUndo, onGone, onToggle, children }: Props) {
  const linger = useLinger(UNDO_MS, leaving ? onGone : undefined)
  const undo = useRef<HTMLButtonElement>(null)
  const row = useRef<HTMLLIElement>(null)
  useKeepFocus(row)
  const when = rowWhen(task, today)
  const done = leaving?.why === 'done'
  // The button that was pressed is gone, so focus moves to Undo.
  const takeFocus = !!leaving && !done
  useEffect(() => { if (takeFocus) undo.current?.focus() }, [takeFocus])
  // A row opened low on the screen would put its fields behind the capture bar.
  useEffect(() => { if (open) row.current?.scrollIntoView({ block: 'nearest' }) }, [open])

  return (
    <li ref={row} {...linger}>
      <div className="task">
        <label className="box">
          <input
            type="checkbox" aria-label={task.title} checked={done} disabled={takeFocus}
            onChange={done ? onUndo : onDone}
          />
          <Check />
        </label>
        <button
          type="button" className={leaving ? 'task-title quiet' : 'task-title'}
          aria-expanded={open} disabled={!!leaving} onClick={onToggle}
        >
          {task.title}
        </button>
        {leaving
          ? <button ref={undo} type="button" className="link" onClick={onUndo}>{copy.undo}</button>
          : when && <span className="quiet small">{whenText(when)}</span>}
      </div>
      {children}
    </li>
  )
}
