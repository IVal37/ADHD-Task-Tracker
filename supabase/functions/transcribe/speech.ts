// The speech provider. Swapping it means changing this file only.
export const groq = (key: string, send: typeof fetch = fetch) => async (audio: Blob, language: string): Promise<string> => {
  const form = new FormData()
  // The provider reads the format from the name.
  form.append('file', audio, audio.type === 'audio/mp4' ? 'clip.mp4' : 'clip.webm')
  form.append('model', 'whisper-large-v3-turbo')
  form.append('language', language)
  form.append('response_format', 'json')
  form.append('temperature', '0')
  const response = await send('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form,
  })
  // The error body can quote the request, so only the status goes further.
  if (!response.ok) throw new Error(`speech provider answered ${response.status}`)
  const { text } = await response.json() as { text?: string }
  return (text ?? '').trim()
}
