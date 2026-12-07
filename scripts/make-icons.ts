// One-off: renders the app icon to PNG. Run `node scripts/make-icons.ts`, then commit public/.
// Needs Chromium: `npx playwright install chromium`.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { tokens } from './tokens.ts'

// A plain lit doorway on the dusk ground. No text, no glyphs. Full-bleed, so it also works as maskable.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${tokens.groundDusk}"/>
  <rect x="172" y="120" width="168" height="272" fill="${tokens.lit}"/>
</svg>
`

const out = (file: string) => fileURLToPath(new URL(`../public/${file}`, import.meta.url))

writeFileSync(out('favicon.svg'), svg)

const sizes: [string, number][] = [['pwa-192.png', 192], ['pwa-512.png', 512], ['apple-touch-icon.png', 180]]
const browser = await chromium.launch()
for (const [file, size] of sizes) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;utf8,${encodeURIComponent(svg)}" width="${size}" height="${size}" style="display:block"></body>`)
  await page.screenshot({ path: out(file) })
  await page.close()
}
await browser.close()
