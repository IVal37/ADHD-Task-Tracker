import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { copy } from './src/copy.ts'
import { tokens } from './scripts/tokens.ts'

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
        .replaceAll('%GROUND_DAY%', tokens.groundDay)
        .replaceAll('%GROUND_DUSK%', tokens.groundDusk),
  },
})

export default defineConfig({
  base,
  plugins: [
    react(),
    fillHtml(),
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
      },
    }),
  ],
})
