import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { copy } from './src/copy.ts'
import { pushWorker } from './src/ui/pushWorker.ts'
import { tokens } from './scripts/tokens.ts'
import { lookScript } from './src/ui/look.ts'

// `/<repo>/` on GitHub Pages at first, `/` once the custom domain is on.
const base = process.env.BASE_PATH || '/'

const fillHtml = (): Plugin => ({
  name: 'fill-html',
  transformIndexHtml: {
    order: 'pre',
    handler: html =>
      html
        .replaceAll('%APP_NAME%', copy.appName)
        .replaceAll('%APP_DESCRIPTION%', copy.appDescription)
        .replaceAll('%FEEDBACK_EMAIL%', copy.feedbackEmail)
        .replaceAll('%GROUND_DAY%', tokens.groundDay)
        .replaceAll('%GROUND_DUSK%', tokens.groundDusk)
        .replace('%LOOK_SCRIPT%', () => lookScript()),
  },
})

const pushScript = (): Plugin => ({
  name: 'push-script',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'push-sw.js', source: pushWorker(copy.appName, copy.nudge.text) })
  },
})

export default defineConfig({
  base,
  // The app, and two static pages beside it.
  build: {
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL('index.html', import.meta.url)),
        about: fileURLToPath(new URL('about/index.html', import.meta.url)),
        privacy: fileURLToPath(new URL('privacy/index.html', import.meta.url)),
      },
    },
  },
  plugins: [
    react(),
    fillHtml(),
    pushScript(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: copy.appName,
        short_name: copy.appName,
        description: copy.appDescription,
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: tokens.groundDay,
        theme_color: tokens.groundDay,
        // Android's share menu and long-press shortcut fill the capture field. Neither saves.
        share_target: { action: './', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
        shortcuts: [{ name: copy.capture.shortcut, url: './?add=' }],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
        // Adds the nudge's push handling to the generated worker.
        importScripts: ['push-sw.js'],
        // These are pages of their own, not the app.
        navigateFallbackDenylist: [/\/about\/?$/, /\/privacy\/?$/],
      },
    }),
  ],
})
