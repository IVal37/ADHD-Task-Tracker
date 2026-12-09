import type { ReactNode } from 'react'

/** The lit area on Now: the next thing to do. It steps back while Add is lit. */
export function Door({ dim, children }: { dim: boolean; children: ReactNode }) {
  return <section className="door" data-dim={dim || undefined}>{children}</section>
}
