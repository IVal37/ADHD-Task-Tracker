import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'

/** Redraws after any write to what `query` read. `query` must be a stable function. */
export function useLive<T>(query: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: result => setValue(() => result),
      error: error => console.error(error),
    })
    return () => subscription.unsubscribe()
  }, [query])
  return value
}
