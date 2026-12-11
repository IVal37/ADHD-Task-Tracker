import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './styles/tokens.css'
import './styles/base.css'
import { App } from './App.tsx'
import { db } from './data/db.ts'
import { CrashScreen, StorageBlocked } from './ui/Problems.tsx'
import { restoreLook } from './ui/theme.ts'
import { watchForUpdates } from './ui/update.ts'

// New versions wait for Update, or until the app is fully closed.
watchForUpdates(registerSW)
const root = createRoot(document.getElementById('root')!)
// Everything lives in IndexedDB, so a browser that won't open it gets one plain screen.
db.open()
  .then(() => {
    restoreLook().catch((error: unknown) => console.error(error))
    root.render(
      <StrictMode>
        <CrashScreen>
          <App />
        </CrashScreen>
      </StrictMode>,
    )
  })
  .catch((error: unknown) => {
    console.error(error)
    root.render(<StorageBlocked />)
  })
