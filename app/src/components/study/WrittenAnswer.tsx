import { useEffect, useRef, type ReactNode } from 'react'
import { motion } from 'motion/react'
import clsx from 'clsx'
import { t } from '../../i18n/vi'
import { grade, KANJI, type Grade } from '../../lib/grade'
import { Button } from '../ui/Button'

interface WrittenAnswerProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  result?: { grade: Grade; expected: string }
  /** Shown with the result: how the word is read. */
  reading?: ReactNode
  onOverride?: () => void
  onContinue?: () => void
  placeholder?: string
  autoFocusKey?: string
  hint?: string
  /** Language of the expected answer. */
  lang?: string
}

const TONE: Record<Grade, { border: string; bg: string; label: string; text: string }> = {
  correct: {
    border: 'border-mint',
    bg: 'bg-mint-soft',
    label: t.common.correct,
    text: 'text-mint-ink',
  },
  typo: {
    border: 'border-lemon',
    bg: 'bg-lemon-soft',
    label: t.study.almost,
    text: 'text-lemon-ink',
  },
  incorrect: {
    border: 'border-coral',
    bg: 'bg-coral-soft',
    label: t.study.correctAnswer,
    text: 'text-coral-ink',
  },
}

export function WrittenAnswer({
  value,
  onChange,
  onSubmit,
  result,
  reading,
  onOverride,
  onContinue,
  placeholder = t.common.typeAnswer,
  autoFocusKey,
  hint,
  lang,
}: WrittenAnswerProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [autoFocusKey])

  const tone = result ? TONE[result.grade] : undefined

  return (
    <div>
      <div
        className={clsx(
          'rounded-xl border-2 px-5 py-4 transition-colors',
          tone ? `${tone.border} ${tone.bg}` : 'border-[var(--oq-line)] bg-[var(--oq-surface)]',
          result?.grade === 'incorrect' && 'animate-shake',
        )}
      >
        <label className="block text-xs font-bold text-[var(--oq-text-faint)]">
          {t.study.yourAnswer}
        </label>
        <input
          ref={inputRef}
          value={value}
          lang={lang}
          readOnly={Boolean(result)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter that picks a Japanese conversion is not an answer yet.
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (result) onContinue?.()
            else onSubmit()
          }}
          placeholder={placeholder}
          aria-label={t.study.yourAnswer}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="mt-1 w-full bg-transparent text-lg font-semibold outline-none placeholder:font-normal placeholder:text-[var(--oq-text-faint)]"
        />
      </div>

      {result && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4"
          role="status"
        >
          <p className={clsx('text-sm font-bold', tone?.text)}>{tone?.label}</p>
          {/* Right in kana still shows the kanji, and right for another card with
              the same prompt shows what this one says. */}
          {(result.grade !== 'correct' ||
            (KANJI.test(result.expected) && !KANJI.test(value)) ||
            grade(value, result.expected, false, { lang }) === 'incorrect') && (
            <p lang={lang} className="mt-1 text-lg font-semibold">{result.expected}</p>
          )}
          {reading}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {onContinue && (
              <Button onClick={onContinue}>
                {t.common.continue}{' '}
                <span aria-hidden className="ml-1 opacity-60">
                  ↵
                </span>
              </Button>
            )}
            {result.grade !== 'correct' && onOverride && (
              <Button variant="ghost" size="sm" onClick={onOverride}>
                {t.study.iWasRight}
              </Button>
            )}
          </div>
        </motion.div>
      )}

      {!result && (
        <div className="mt-4 flex items-center justify-between gap-4">
          <span className="text-xs text-[var(--oq-text-faint)]">{hint}</span>
          <Button onClick={onSubmit} disabled={!value.trim()}>
            {t.study.submit}
          </Button>
        </div>
      )}
    </div>
  )
}
