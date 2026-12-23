import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ignoreRepeatClick, onWindowClick } from './repeatClick'

/** Sends a click through the guard at a chosen moment; true when it got through. */
function click(at: number, x = 300, y = 20, detail = 1): boolean {
  const e = new MouseEvent('click', { clientX: x, clientY: y, detail, cancelable: true })
  Object.defineProperty(e, 'timeStamp', { value: at })
  const stop = vi.spyOn(e, 'stopImmediatePropagation')
  onWindowClick(e)
  expect(stop.mock.calls.length > 0).toBe(e.defaultPrevented)
  return !e.defaultPrevented
}

/** Each test starts long after the one before. */
let now = 0
beforeEach(() => {
  now += 100_000
})
afterEach(() => click(now + 50_000, 900, 900))

describe('ignoreRepeatClick', () => {
  it.each([60, 100, 200, 350])('drops a second click %i ms after leaving', (gap) => {
    click(now)
    ignoreRepeatClick()
    expect(click(now + gap)).toBe(false)
  })

  it('keeps dropping while the same spot is being hammered, then lets go', () => {
    click(now)
    ignoreRepeatClick()
    expect(click(now + 300)).toBe(false)
    expect(click(now + 600)).toBe(false)
    expect(click(now + 1400)).toBe(true)
    expect(click(now + 1500)).toBe(true)
  })

  it('leaves clicks elsewhere, and everything after one, alone', () => {
    click(now)
    ignoreRepeatClick()
    expect(click(now + 80, 100, 400)).toBe(true)
    expect(click(now + 160)).toBe(true)
  })

  it('does not touch the keyboard, or double clicks nobody guarded', () => {
    click(now)
    expect(click(now + 100)).toBe(true)
    ignoreRepeatClick()
    expect(click(now + 200, 0, 0, 0)).toBe(true)
  })
})
