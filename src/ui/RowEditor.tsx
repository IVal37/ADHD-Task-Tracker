import { useEffect, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { couldntSave } from './saveNote.ts'
import { applyToRule, editTask, type Details, type RuleField } from '../data/tasks.ts'
import type { RepeatRow, TaskRow } from '../data/types.ts'
import { KINDS, type Kind } from '../lib/capture.ts'
import { Choices } from './Choices.tsx'
import { ruleText } from './format.ts'
import { Check } from './icons.tsx'

const TIMES = [5, 20, 60] as const
const EFFORTS = [1, 2, 3] as const
// A write that didn't go through says so, in the one shared line.
const report = couldntSave

type Props = {
  task: TaskRow
  rule: RepeatRow | undefined
  onRepeat: (kind: Exclude<Kind, 'once'>) => void
  onNotToday: () => void
  onNotNeeded: () => void
}

/** The row opened in place. Unset fields show as unset: guesses are never stored (SPEC 3.1). */
export function RowEditor({ task, rule, onRepeat, onNotToday, onNotNeeded }: Props) {
  const [changed, setChanged] = useState<ReadonlySet<RuleField>>(new Set())
  const keep = useRef<HTMLDivElement>(null)
  // Not after typing: a scroll then would move the button being tapped.
  const reveal = changed.size > 0 && !changed.has('first_step')
  useEffect(() => { if (reveal) keep.current?.scrollIntoView({ block: 'nearest' }) }, [reveal])

  const edit = (details: Details) => {
    editTask(task.id, details).catch(report)
    const keys = (Object.keys(details) as (keyof Details)[]).filter((key): key is RuleField => key !== 'due_on')
    if (rule && keys.length) setChanged(before => new Set([...before, ...keys]))
  }

  const saveStep = (value: string) => {
    if (value.trim() !== (task.first_step ?? '')) edit({ first_step: value })
  }

  return (
    <div className="editor">
      <label className="stack">
        <span className="quiet small">{copy.list.firstStep}</span>
        <input
          className="field" type="text" maxLength={300} defaultValue={task.first_step ?? ''} enterKeyHint="done"
          onBlur={event => saveStep(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
        />
      </label>
      <div className="stack">
        <span className="quiet small">{copy.list.time}</span>
        <Choices
          label={copy.list.time} options={TIMES} names={copy.list.times}
          selected={TIMES.find(t => t === task.minutes) ?? null}
          onPick={minutes => edit({ minutes: minutes === task.minutes ? null : minutes })}
        />
      </div>
      <div className="stack">
        <span className="quiet small">{copy.list.effort}</span>
        <Choices
          label={copy.list.effort} options={EFFORTS} names={copy.list.efforts}
          selected={EFFORTS.find(e => e === task.effort) ?? null}
          onPick={effort => edit({ effort: effort === task.effort ? null : effort })}
        />
      </div>
      <div>
        <button type="button" className="choice" aria-pressed={task.important} onClick={() => edit({ important: !task.important })}>
          {task.important && <Check />}
          {copy.list.important}
        </button>
      </div>
      {!task.repeat_id && (
        <label className="stack">
          <span className="quiet small">{copy.list.due}</span>
          <input
            className="field" type="date" defaultValue={task.due_on ?? ''}
            // Uncontrolled, because typing a year passes through values like 0002, which aren't saved.
            onChange={event => {
              const day = event.target.value
              if (!day || day >= '2000') edit({ due_on: day || null })
            }}
          />
        </label>
      )}
      <div className="stack">
        <span className="quiet small">{copy.list.repeat}</span>
        {rule ? (
          <p className="between">
            <span>{ruleText(rule)}</span>
            <a className="link" href="#/repeats">{copy.tabs.repeats}</a>
          </p>
        ) : (
          <Choices
            label={copy.list.repeat} options={KINDS} names={copy.kinds} selected="once"
            onPick={kind => { if (kind !== 'once') onRepeat(kind) }}
          />
        )}
      </div>
      {task.skips >= 3 && <p className="quiet">{copy.list.smaller}</p>}
      <p className="between">
        <button type="button" className="link" onClick={onNotToday}>{copy.list.notToday}</button>
        <button type="button" className="link" onClick={onNotNeeded}>{copy.list.notNeeded}</button>
      </p>
      {/* Last, so that appearing never moves a button above it. */}
      {changed.size > 0 && (
        <div ref={keep} className="stack" role="status">
          <p>{copy.list.keep}</p>
          <p className="between">
            <button
              type="button" className="link"
              onClick={() => { applyToRule(task.id, [...changed]).catch(report); setChanged(new Set()) }}
            >
              {copy.list.everyTime}
            </button>
            <button type="button" className="link" onClick={() => setChanged(new Set())}>{copy.list.justThisOne}</button>
          </p>
        </div>
      )}
    </div>
  )
}
