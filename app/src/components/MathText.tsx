import { useMemo } from 'react'
import katex from 'katex'
import { splitMathSegments } from '../lib/mathSegments'

const MAX_EXPR_LENGTH = 4000

function renderKatex(expr: string, displayMode: boolean): string | null {
  if (expr.length > MAX_EXPR_LENGTH) return null
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      maxExpand: 1000,
      maxSize: 15,
    })
  } catch {
    return null
  }
}

/**
 * Renders untrusted question/option/explanation text with local KaTeX support.
 * Plain text is always rendered as React text nodes (XSS-safe); KaTeX runs with `trust: false`
 * and bounded `maxSize` / expression length to prevent layout or CPU bombs.
 */
export function MathText({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => splitMathSegments(text), [text])

  return (
    <span className={className ? `whitespace-pre-line break-words ${className}` : 'whitespace-pre-line break-words'}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') return <span key={idx}>{seg.value}</span>
        const displayMode = seg.kind === 'block'
        const html = renderKatex(seg.value, displayMode)
        if (!html) {
          return (
            <code key={idx} className="rounded bg-[var(--oq-bg)] px-1 text-sm break-all">
              {displayMode ? `$$${seg.value}$$` : `$${seg.value}$`}
            </code>
          )
        }
        return displayMode ? (
          <span
            key={idx}
            className="my-2 block max-w-full overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <span
            key={idx}
            className="max-w-full overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )
      })}
    </span>
  )
}
