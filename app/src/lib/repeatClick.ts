/**
 * Leaving a page puts different controls under a finger that may still be
 * tapping. The second half of a double click on "Exit" used to press "Create
 * set", which had just appeared in the same spot.
 *
 * After `ignoreRepeatClick()`, clicks that land where the last one did are
 * dropped until there has been a pause. Everything elsewhere stays live, and
 * so does the keyboard.
 */
const PAUSE_MS = 700
const SAME_SPOT_PX = 30

let last: { x: number; y: number; at: number } | null = null
let guarded = false

/** Exported for tests; the listener below is what calls it. */
export function onWindowClick(e: MouseEvent): void {
  // Enter, Space and some assistive tools also click, with no position to compare.
  if (e.detail === 0 || (e.clientX === 0 && e.clientY === 0)) return
  const repeat =
    guarded &&
    last !== null &&
    // Event times, not the clock: rendering the next page must not use up the pause.
    e.timeStamp - last.at < PAUSE_MS &&
    Math.hypot(e.clientX - last.x, e.clientY - last.y) < SAME_SPOT_PX
  last = { x: e.clientX, y: e.clientY, at: e.timeStamp }
  if (!repeat) {
    guarded = false
    return
  }
  e.preventDefault()
  e.stopImmediatePropagation()
}

if (typeof window !== 'undefined') window.addEventListener('click', onWindowClick, true)

/** Call from the click handler of a control that takes its own place away. */
export function ignoreRepeatClick(): void {
  guarded = true
}
