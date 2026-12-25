import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { configure } from '@testing-library/react'
import { beforeEach } from 'vitest'

// How long `findBy…` and `waitFor` look before giving up; they stop as soon as it is there.
configure({ asyncUtilTimeout: 5000 })

// Drafts, unfinished tests and places in a deck live here; like the database,
// they must not carry over from one test to the next.
beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})

// jsdom has no speech synthesis; every mode must degrade rather than throw.
if (!('speechSynthesis' in window)) {
  Object.defineProperty(window, 'speechSynthesis', {
    writable: true,
    value: {
      speak: () => {},
      cancel: () => {},
      getVoices: () => [],
      addEventListener: () => {},
    },
  })
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    writable: true,
    value: class {
      text: string
      lang = ''
      rate = 1
      voice: unknown = null
      constructor(text: string) {
        this.text = text
      }
    },
  })
}

// jsdom has no media queries. Nothing matches: light theme, not installed.
if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (media: string) => ({
      media,
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })
}

// jsdom has no IntersectionObserver, which Motion needs for `whileInView`.
// Report everything as visible so scroll-reveal content renders in tests.
if (!('IntersectionObserver' in globalThis)) {
  const stub = function (this: unknown, callback: IntersectionObserverCallback) {
    return {
      root: null,
      rootMargin: '',
      thresholds: [] as ReadonlyArray<number>,
      observe(target: Element) {
        callback(
          [{ isIntersecting: true, target } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        )
      },
      unobserve() {},
      disconnect() {},
      takeRecords: () => [] as IntersectionObserverEntry[],
    }
  }
  Object.defineProperty(globalThis, 'IntersectionObserver', { writable: true, value: stub })
}
