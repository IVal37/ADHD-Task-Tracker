/**
 * Text to put in the capture field from `?add=`. Android's share menu sends `title`, `text` and `url`
 * instead. Returns null when none is there, and '' for the "Add a thought" shortcut.
 */
export function readAdd(search: string): string | null {
  const params = new URLSearchParams(search)
  const parts = ['add', 'title', 'text', 'url'].filter(name => params.has(name)).map(name => params.get(name)!.trim())
  if (!parts.length) return null
  // Apps often put the link in both `text` and `url`.
  return parts.filter((part, i) => part && !parts.slice(0, i).some(earlier => earlier.includes(part))).join(' ')
}
