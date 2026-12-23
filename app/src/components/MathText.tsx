import { useMemo } from 'react'
import katex from 'katex'
import { splitMathSegments } from '../lib/mathSegments'

function renderKatex(expr: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      maxExpand: 1000,
    })
  } catch {
    return null
  }
}

/**
 * Renders untrusted question/option/explanation text with local KaTeX support.
 * Plain text is always rendered as React text nodes (XSS-safe); KaTeX runs with `trust: false`.
 */
export function MathText({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => splitMathSegments(text), [text])

  return (
    <span className={className ? `whitespace-pre-line ${className}` : 'whitespace-pre-line'}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') return <span key={idx}>{seg.value}</span>
        const displayMode = seg.kind === 'block'
        const html = renderKatex(seg.value, displayMode)
        if (!html) {
          return (
            <code key={idx} className="rounded bg-[var(--oq-bg)] px-1 text-sm">
              {displayMode ? `$$${seg.value}$$` : `$${seg.value}$`}
            </code>
          )
        }
        return displayMode ? (
          <span
            key={idx}
            className="my-2 block overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <span key={idx} dangerouslySetInnerHTML={{ __html: html }} />
        )
      })}
    </span>
  )
}
