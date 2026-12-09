import { useEffect, useState } from 'react'

/** A number that goes up each time the app comes back into view. */
export function useReturns(): number {
  const [returns, setReturns] = useState(0)
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') setReturns(n => n + 1) }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [])
  return returns
}
