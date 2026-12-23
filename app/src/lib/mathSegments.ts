export interface MathSegment {
  kind: 'text' | 'inline' | 'block'
  value: string
}

/**
 * Returns true if the text between two `$` delimiters looks like prose between
 * two currency amounts (e.g. "$5 và $10", "$5, còn $10", "$5-$10") rather than
 * a mathematical expression (e.g. "$2 \times 3$", "$1 - \alpha$", "$3 + 4$").
 */
function looksLikeCurrencySpan(inner: string, afterClose: string | undefined): boolean {
  const trimmed = inner.trim()
  if (!trimmed) return true
  // "$5-$10": digits followed by hyphen right before "$10"
  if (/^\d[\d.,]*\s*[-–—]\s*$/.test(trimmed) && afterClose !== undefined && /\d/.test(afterClose)) {
    return true
  }
  // Starts with a number followed by a comma/word (prose like "5 và ", "5, còn ")
  // without any LaTeX command or math operator immediately following the number.
  if (/^\d[\d.,]*(?:\s*,\s*|\s+)[a-zA-ZÀ-ỹ]/.test(trimmed) && !/[\\+\-*/=<>^_{}]/.test(trimmed)) {
    return true
  }
  return false
}

/**
 * Splits text into plain text and KaTeX math segments:
 * - Display math: $$...$$ or \[...\]
 * - Inline math:  $...$ or \(...\)
 * Escaped \$ stays literal text; currency like "$5 và $10", "$5-$10", "5$" stays literal.
 * Runs in O(N) linear time even on pathological inputs with tens of thousands of unbalanced `$`.
 */
export function splitMathSegments(input: string): MathSegment[] {
  const out: MathSegment[] = []
  let i = 0
  let buf = ''
  // Track the furthest index where we already proved no closing `$` exists in the current paragraph.
  let noClosingDollarUntil = -1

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

    // Trailing currency like "5$" must not open an inline math span.
    const prevChar = i > 0 ? input[i - 1] : ''
    const isTrailingCurrency = /\d/.test(prevChar)

    if (
      input[i] === '$' &&
      !isTrailingCurrency &&
      input[i + 1] !== '$' &&
      input[i + 1] !== '\n' &&
      i > noClosingDollarUntil
    ) {
      let end = -1
      let scannedTo = i
      for (let j = i + 1; j < input.length; j++) {
        scannedTo = j
        if (input[j] === '\\') {
          j++
          continue
        }
        if (input[j] === '\n' && input[j + 1] === '\n') {
          noClosingDollarUntil = j
          break
        }
        if (input[j] === '$') {
          end = j
          break
        }
      }
      if (end === -1 && scannedTo >= input.length - 1) {
        noClosingDollarUntil = input.length
      }
      if (end !== -1 && end > i + 1) {
        const inner = input.slice(i + 1, end)
        if (!inner.includes('\n') && !looksLikeCurrencySpan(inner, input[end + 1])) {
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
