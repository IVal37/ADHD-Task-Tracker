import { copy } from '../copy.ts'
import { exportData } from '../data/export.ts'

/** Saves a JSON file. Works signed out and offline. */
async function download(today: string): Promise<void> {
  const file = new Blob([JSON.stringify(await exportData(), null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = `${copy.appName.toLowerCase()}-${today}.json`
  link.click()
  // Not at once: some browsers read the file after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

export function ExportData({ today }: { today: string }) {
  return (
    <div className="stack">
      <p>
        <button type="button" className="plain" onClick={() => { download(today).catch((e: unknown) => console.error(e)) }}>
          {copy.exportData.button}
        </button>
      </p>
      <p className="quiet small">{copy.exportData.hint}</p>
    </div>
  )
}
