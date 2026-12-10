// Cloud transcription. The clip goes to the transcribe function and is not kept anywhere.
import { getLocal } from './local.ts'
import { report } from './session.ts'
import { hasProject, supabase } from './supabase.ts'

export type Transcript =
  | { kind: 'text'; text: string }
  | { kind: 'nothing' }
  | { kind: 'cap' }           // this month's clips are used up
  | { kind: 'unreachable' }

export async function canTranscribe(): Promise<boolean> {
  return hasProject && !!await getLocal('account') && !await getLocal('needs_sign_in')
}

export async function transcribe(clip: Blob, locale: string): Promise<Transcript> {
  try {
    const client = await supabase()
    const { data, error } = await client.functions.invoke(`transcribe?lang=${locale.slice(0, 2)}`, {
      body: clip, timeout: 30_000,
    })
    if (error) {
      const answer = (error as { context?: Response }).context
      // The platform can also answer 429, so look for the function's own reason.
      if (answer?.status === 429 && (await answer.json() as { reason?: string }).reason === 'cap') return { kind: 'cap' }
      throw error
    }
    // Speech comes back as a sentence. A task doesn't need its full stop.
    const text = ((data as { text?: string }).text ?? '').trim().replace(/(?<!\.)\.$/, '')
    return text ? { kind: 'text', text } : { kind: 'nothing' }
  } catch (error) {
    report(error)
    return { kind: 'unreachable' }
  }
}
