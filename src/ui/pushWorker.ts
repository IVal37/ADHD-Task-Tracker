// The service worker's half of the nudge, written out as push-sw.js when the app is built
// (vite.config.ts), so its words come from copy.ts like all the others. A push carries nothing:
// lock screens are public, and the text is always the same.

export function pushWorker(title: string, body: string): string {
  const words = JSON.stringify({ title, body, icon: 'pwa-192.png' })
  return `const nudge = ${words}

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification(nudge.title, { body: nudge.body, icon: nudge.icon, tag: 'nudge' }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const now = self.registration.scope + '#/now'
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async open => {
    if (!open.length) return self.clients.openWindow(now)
    const app = await open[0].focus()
    // Someone in the middle of a task stays there.
    if (!app.url.endsWith('#/doing')) await app.navigate(now).catch(() => {})
  }))
})
`
}
