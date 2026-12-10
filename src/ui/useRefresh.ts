import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { countEvent, flushCounts } from '../data/counts.ts'
import { refreshRepeats } from '../data/refresh.ts'
import { flushAfterWrites, report as reportSync, syncNow } from '../data/session.ts'
import { getSetting } from '../data/settings.ts'
import { today } from '../data/today.ts'

// How long a slow network may hold back today's repeats.
const PATIENCE = 3000

/**
 * Keeps repeats current: on open, when the app comes back, when the day changes while open,
 * and when the day start is changed. A signed-in device syncs first, then refreshes.
 * Returns the user's day, or '' for the instant before it is known.
 */
export function useRefresh(): string {
  const [current, setCurrent] = useState('')
  useEffect(() => {
    let lastDay = ''
    const refresh = async () => {
      const day = await today()
      setCurrent(day)
      await refreshRepeats(day)
      lastDay = day
    }
    const report = (error: unknown) => console.error(error)
    const run = async () => {
      setCurrent(await today())
      let late = false
      const synced = syncNow().catch(reportSync).then(() => (late ? refresh() : undefined)).catch(report)
      await Promise.race([synced, new Promise(done => window.setTimeout(done, PATIENCE))])
      late = true
      await refresh()
      flushCounts().catch(reportSync)
    }
    const onReturn = (event: Event) => {
      if (document.visibilityState !== 'visible') return
      // Focus follows a return too, so only the page coming into view counts as one.
      if (event.type === 'visibilitychange') countEvent('opened')
      run().catch(report)
    }
    // Checking once a minute also covers a clock change and a phone that slept through 4 am.
    const timer = window.setInterval(() => {
      today().then(day => (day === lastDay ? undefined : run())).catch(report)
    }, 60_000)

    // Runs on open, and again when the day start is changed.
    let opening = true
    const setting = liveQuery(() => getSetting('day_start_hour')).subscribe({
      next: () => {
        const start = opening ? run : refresh
        if (opening) countEvent('opened')
        opening = false
        start().catch(report)
      },
      error: report,
    })
    const stopFlushing = flushAfterWrites()
    // Ask the browser not to clear local tasks. It may say no, and nothing depends on the answer.
    navigator.storage?.persist?.().catch(report)
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    window.addEventListener('online', onReturn)
    return () => {
      window.clearInterval(timer)
      setting.unsubscribe()
      stopFlushing()
      window.removeEventListener('online', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [])
  return current
}
