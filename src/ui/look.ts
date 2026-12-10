// Kept free of imports: vite.config.ts reads it, and index.html runs applyLook before the app loads.

export type Theme = 'system' | 'day' | 'dusk'
export type Look = { theme: Theme; lower: boolean }

export const LOOK_KEY = 'sidedoor-look'

/**
 * Sets the theme on <html> and points the theme-color tags at it. index.html runs this same
 * function from the stored copy, so it must not use anything from outside its own body.
 */
export function applyLook(look: Look): void {
  const root = document.documentElement
  if (look.theme === 'system') delete root.dataset.theme
  else root.dataset.theme = look.theme
  if (look.lower) root.dataset.contrast = 'lower'
  else delete root.dataset.contrast
  // Each tag carries the scheme its colour is for. A chosen theme shows only its own.
  const mine = look.theme === 'day' ? 'light' : 'dark'
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(meta => {
    const scheme = meta.dataset.scheme
    meta.media = look.theme === 'system' ? `(prefers-color-scheme: ${scheme})` : scheme === mine ? 'all' : 'not all'
  })
}

/** The inline script for index.html: applies the stored copy, and never stops the page. */
export const lookScript = () =>
  `try{var l=JSON.parse(localStorage.getItem(${JSON.stringify(LOOK_KEY)})||'null');if(l)(${applyLook.toString()})(l)}catch(e){}`
