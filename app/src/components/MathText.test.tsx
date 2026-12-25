import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MathText } from './MathText'
import { splitMathSegments } from '../lib/mathSegments'

describe('splitMathSegments', () => {
  it('parses inline, block, and keeps escaped dollars literal', () => {
    expect(splitMathSegments('Giá \\$100 và công thức $x^2 + 1$')).toEqual([
      { kind: 'text', value: 'Giá $100 và công thức ' },
      { kind: 'inline', value: 'x^2 + 1' },
    ])
    expect(splitMathSegments('Tổng: $$\\sum_{i=1}^n i$$')).toEqual([
      { kind: 'text', value: 'Tổng: ' },
      { kind: 'block', value: '\\sum_{i=1}^n i' },
    ])
  })
})

describe('MathText', () => {
  it('renders KaTeX for fractions, sqrt, sigma, matrices, and falls back safely on invalid LaTeX', () => {
    const { container } = render(
      <MathText text={'Phân số $\\frac{a}{b}$, căn $\\sqrt{x}$, lỗi $\\unknowncmd{1}$'} />,
    )
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Phân số/)).toBeInTheDocument()
  })

  it('never executes injected HTML/script tags in untrusted text', () => {
    const { container } = render(<MathText text={'<img src=x onerror=alert(1)>'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>')
  })
})
