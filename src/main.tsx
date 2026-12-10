import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './styles/tokens.css'
import './styles/base.css'
import { App } from './App.tsx'
import { restoreLook } from './ui/theme.ts'

// New versions wait until the app is fully closed. The update prompt comes in Phase 7.
registerSW({ immediate: true })
restoreLook().catch((error: unknown) => console.error(error))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
