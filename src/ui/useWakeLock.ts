import { useEffect } from 'react'

/** Keeps the screen on where the phone allows it. Doing works the same without it. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let over = false
    const ignore = () => {} // low battery can refuse
    const ask = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock?.request('screen').then(got => {
        if (over) return got.release()
        lock = got
      }).catch(ignore)
    }
    ask()
    // The browser drops the lock when the app is hidden.
    document.addEventListener('visibilitychange', ask)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', ask)
      lock?.release().catch(ignore)
    }
  }, [])
}
