import { useEffect } from 'react'

type Handler = (event: KeyboardEvent) => void

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

/**
 * Whether focus was last moved with Tab. Someone who clicked "next" and then
 * presses Space wants to flip the card; someone who tabbed to a button and
 * presses Space wants that button. The focused element is the same in both
 * cases, so how it got focus is what tells them apart.
 */
let focusFromKeyboard = true
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      // Motion fires a made-up pointerdown, with no pointer type, for Enter on a
      // focused button. Counting that as a click swallowed the key press.
      if (e.pointerType !== '') focusFromKeyboard = false
    },
    true,
  )
  window.addEventListener('keydown', (e) => e.key === 'Tab' && (focusFromKeyboard = true), true)
}

function activatesFocusedControl(event: KeyboardEvent): boolean {
  return (
    focusFromKeyboard &&
    (event.key === 'Enter' || event.key === ' ') &&
    event.target instanceof HTMLElement &&
    event.target.closest('button, a[href], summary, [role="button"], [role="switch"]') !== null
  )
}

/**
 * Global key bindings. Handlers do not fire while the user is typing
 * unless the binding is prefixed with `!` (e.g. `!Enter`).
 */
export function useKeyboard(bindings: Record<string, Handler | undefined>, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      // Browser and OS shortcuts are not ours, and a held Enter must not run
      // through several questions.
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
      const typing = isTypingTarget(event.target)
      if (event.repeat && event.key === 'Enter') {
        if (!typing) event.preventDefault()
        return
      }
      const direct = bindings[`!${event.key}`]
      if (direct) {
        direct(event)
        return
      }
      if (typing || activatesFocusedControl(event)) return
      const handler = bindings[event.key]
      if (handler) {
        event.preventDefault()
        handler(event)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
}
