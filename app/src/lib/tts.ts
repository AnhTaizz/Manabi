/** Thin wrapper over the Web Speech API. Silently no-ops when unsupported. */

import { t } from '../i18n/vi'

let voices: SpeechSynthesisVoice[] = []

function loadVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  voices = window.speechSynthesis.getVoices()
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices()
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
}

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (!voices.length) loadVoices()
  // Some Android voices call themselves ja_JP.
  const code = (value: string) => value.toLowerCase().replace('_', '-')
  return (
    voices.find((v) => code(v.lang) === code(lang)) ??
    voices.find((v) => code(v.lang).startsWith(code(lang).slice(0, 2)))
  )
}

/**
 * No voice for this language, so it would be read with the sounds of another or
 * not at all. An empty list says nothing: some browsers never fill it in.
 */
export function voiceMissing(lang: string): boolean {
  if (!ttsSupported()) return false
  const voice = pickVoice(lang)
  return voices.length > 0 && voice === undefined
}

export function onVoicesChanged(listener: () => void): () => void {
  if (!ttsSupported()) return () => {}
  const changed = () => {
    loadVoices()
    listener()
  }
  window.speechSynthesis.addEventListener?.('voiceschanged', changed)
  return () => window.speechSynthesis.removeEventListener?.('voiceschanged', changed)
}

export function speak(text: string, lang = 'en-US', rate = 1): void {
  if (!ttsSupported() || !text.trim()) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = rate
  const voice = pickVoice(lang)
  if (voice) utterance.voice = voice
  window.speechSynthesis.speak(utterance)
}

export function stopSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.cancel()
}

export const LANGUAGES: Array<{ code: string; label: string }> = Object.entries(t.languages).map(
  ([code, label]) => ({ code, label }),
)

/** "tiếng Nhật", for the middle of a sentence. */
export function languageName(code: string): string {
  const label = LANGUAGES.find((language) => language.code === code)?.label ?? code
  return label.replace(/^Tiếng/, 'tiếng')
}
