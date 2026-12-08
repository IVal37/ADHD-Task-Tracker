import { useEffect } from 'react'
import { refreshRepeats } from '../data/refresh.ts'
import { today } from '../data/today.ts'

/** Keeps repeats current: on open, when the app comes back, and when the day changes while open. */
export function useRefresh() {
  useEffect(() => {
    let lastDay = ''
    const run = async () => {
      const day = await today()
      await refreshRepeats(day)
      lastDay = day
    }
    const report = (error: unknown) => console.error(error)
    const onReturn = () => {
      if (document.visibilityState === 'visible') run().catch(report)
    }
    // Checking once a minute also covers a clock change and a phone that slept through 4 am.
    const timer = window.setInterval(() => {
      today().then(day => (day === lastDay ? undefined : run())).catch(report)
    }, 60_000)

    run().catch(report)
    // Ask the browser not to clear local tasks. It may say no, and nothing depends on the answer.
    navigator.storage?.persist?.().catch(report)
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [])
}
