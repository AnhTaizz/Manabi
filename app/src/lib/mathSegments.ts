export interface MathSegment {
  kind: 'text' | 'inline' | 'block'
  value: string
}

/**
 * Splits text into plain text and KaTeX math segments:
 * - Display math: $$...$$ or \[...\]
 * - Inline math:  $...$ or \(...\)
 * Escaped \$ stays literal text; bare currency like "$100" without a valid closing $ stays literal.
 */
export function splitMathSegments(input: string): MathSegment[] {
  const out: MathSegment[] = []
  let i = 0
  let buf = ''

  const flush = () => {
    if (buf) {
      out.push({ kind: 'text', value: buf })
      buf = ''
    }
  }

  while (i < input.length) {
    if (input[i] === '\\' && input[i + 1] === '$') {
      buf += '$'
      i += 2
      continue
    }

    if (input[i] === '$' && input[i + 1] === '$') {
      const end = input.indexOf('$$', i + 2)
      if (end !== -1 && end > i + 2) {
        flush()
        out.push({ kind: 'block', value: input.slice(i + 2, end).trim() })
        i = end + 2
        continue
      }
    }

    if (input[i] === '\\' && input[i + 1] === '[') {
      const end = input.indexOf('\\]', i + 2)
      if (end !== -1 && end > i + 2) {
        flush()
        out.push({ kind: 'block', value: input.slice(i + 2, end).trim() })
        i = end + 2
        continue
      }
    }

    if (input[i] === '\\' && input[i + 1] === '(') {
      const end = input.indexOf('\\)', i + 2)
      if (end !== -1 && end > i + 2) {
        flush()
        out.push({ kind: 'inline', value: input.slice(i + 2, end).trim() })
        i = end + 2
        continue
      }
    }

    if (input[i] === '$' && input[i + 1] !== '$' && input[i + 1] !== ' ' && input[i + 1] !== '\n') {
      let end = -1
      for (let j = i + 1; j < input.length; j++) {
        if (input[j] === '\\') {
          j++
          continue
        }
        if (input[j] === '\n' && input[j + 1] === '\n') break
        if (input[j] === '$' && input[j - 1] !== ' ') {
          end = j
          break
        }
      }
      if (end !== -1 && end > i + 1) {
        const inner = input.slice(i + 1, end)
        const looksLikeCurrencyPair = /^\d[\d.,]*\s+/.test(inner)
        if (!looksLikeCurrencyPair) {
          flush()
          out.push({ kind: 'inline', value: inner.trim() })
          i = end + 1
          continue
        }
      }
    }

    buf += input[i]
    i++
  }

  flush()
  return out
}
