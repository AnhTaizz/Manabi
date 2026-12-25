import { useEffect, useState } from 'react'
import { onVoicesChanged, voiceMissing } from '../lib/tts'

/** Whether this device is known to have no voice for the language. */
export function useNoVoice(lang: string | undefined): boolean {
  // Browsers hand over their voices a moment after the page loads.
  const [, listAgain] = useState(0)
  useEffect(() => onVoicesChanged(() => listAgain((n) => n + 1)), [])
  return lang !== undefined && voiceMissing(lang)
}
