import { useEffect, useState } from 'react'
import { firstRunStep } from '../data/firstRun.ts'
import { setLocal, type FirstRunStep } from '../data/local.ts'
import { inIphoneTab } from './platform.ts'

const report = (error: unknown) => console.error(error)

/** The step to show, or null for the instant before it is known. Moving on is remembered. */
export function useFirstRun(): [FirstRunStep | null, (next: FirstRunStep) => void] {
  const [step, setStep] = useState<FirstRunStep | null>(null)
  useEffect(() => {
    firstRunStep(inIphoneTab()).then(setStep).catch(error => {
      report(error)
      setStep('done')
    })
  }, [])
  const move = (next: FirstRunStep) => {
    setStep(next)
    if (next === 'done') window.location.hash = '#/now'
    setLocal('first_run', next).catch(report)
  }
  return [step, move]
}
