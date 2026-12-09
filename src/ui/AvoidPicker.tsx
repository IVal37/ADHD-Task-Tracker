import { useEffect, useRef, useState } from 'react'
import { copy } from '../copy.ts'
import { ROWS_AT_REST } from '../lib/list.ts'

type Props = { tasks: { id: string; title: string }[]; onPick: (id: string) => void; onBack: () => void }

export function AvoidPicker({ tasks, onPick, onBack }: Props) {
  const [all, setAll] = useState(false)
  const question = useRef<HTMLHeadingElement>(null)
  useEffect(() => { question.current?.focus() }, [])
  const shown = all ? tasks : tasks.slice(0, ROWS_AT_REST)

  return (
    <>
      <h2 ref={question} className="task-name" tabIndex={-1}>{copy.now.whichOne}</h2>
      <ul className="answers">
        {shown.map(task => (
          <li key={task.id}>
            <button type="button" className="answer" onClick={() => onPick(task.id)}>{task.title}</button>
          </li>
        ))}
      </ul>
      {shown.length < tasks.length && (
        <button type="button" className="link" onClick={() => setAll(true)}>{copy.list.showMore(tasks.length - shown.length)}</button>
      )}
      <button type="button" className="link" onClick={onBack}>{copy.back}</button>
    </>
  )
}
