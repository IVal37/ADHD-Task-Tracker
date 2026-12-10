// Theme and lower contrast belong to this device. Dexie holds them; localStorage keeps a copy
// that index.html reads before the first paint, so the app never flashes the other theme.
import { getLocal, setLocal } from '../data/local.ts'
import { applyLook, LOOK_KEY, type Look } from './look.ts'

function mirror(look: Look) {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look))
  } catch {
    // Storage blocked: the theme still applies until the page closes.
  }
}

export async function storedLook(): Promise<Look> {
  const [theme, lower] = await Promise.all([getLocal('theme'), getLocal('lower_contrast')])
  return { theme, lower }
}

/** On open, Dexie wins over the copy, in case the copy was cleared or is out of date. */
export async function restoreLook(): Promise<void> {
  const look = await storedLook()
  applyLook(look)
  mirror(look)
}

export async function setLook(look: Look): Promise<void> {
  applyLook(look)
  mirror(look)
  await Promise.all([setLocal('theme', look.theme), setLocal('lower_contrast', look.lower)])
}
