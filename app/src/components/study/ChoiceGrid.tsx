import { motion } from 'motion/react'
import clsx from 'clsx'
import { IconCheck, IconClose } from '../ui/Icon'
import type { Term } from '../../lib/types'

export interface ChoiceState {
  pickedId?: string
  correctId?: string
}

interface ChoiceGridProps {
  choices: Term[]
  /** Which side of each choice to display. */
  side: 'term' | 'definition'
  state: ChoiceState
  /** Language of the side shown, so the right glyphs and voice are used. */
  lang?: string
  disabled?: boolean
  onPick: (choice: Term) => void
}

export function ChoiceGrid({ choices, side, state, lang, disabled, onPick }: ChoiceGridProps) {
  const answered = state.pickedId !== undefined

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {choices.map((choice, i) => {
        const isCorrect = answered && choice.id === state.correctId
        const isWrongPick = answered && choice.id === state.pickedId && !isCorrect

        return (
          <motion.button
            key={choice.id}
            type="button"
            disabled={disabled || answered}
            onClick={() => onPick(choice)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04, duration: 0.18 }}
            whileHover={answered ? undefined : { y: -2 }}
            whileTap={answered ? undefined : { scale: 0.99 }}
            className={clsx(
              'flex min-h-[76px] items-center gap-3 rounded-xl border-2 px-5 py-4 text-left transition-colors',
              'bg-[var(--oq-surface)] disabled:cursor-default',
              isCorrect && 'border-mint bg-mint-soft',
              isWrongPick && 'animate-shake border-coral bg-coral-soft',
              !isCorrect && !isWrongPick && 'border-[var(--oq-line)] hover:border-indigo-oq',
              answered && !isCorrect && !isWrongPick && 'opacity-60',
            )}
          >
            <span
              className={clsx(
                'grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-bold',
                isCorrect
                  ? 'bg-mint-ink text-[var(--oq-surface)]'
                  : isWrongPick
                    ? 'bg-coral-ink text-[var(--oq-surface)]'
                    : 'bg-[var(--oq-bg)] text-[var(--oq-text-faint)]',
              )}
            >
              {isCorrect ? (
                <IconCheck width={14} height={14} />
              ) : isWrongPick ? (
                <IconClose width={14} height={14} />
              ) : (
                i + 1
              )}
            </span>
            <span lang={lang} className="min-w-0 text-base leading-snug wrap-anywhere sm:text-[15px]">
              {side === 'term' ? choice.term : choice.definition}
            </span>
          </motion.button>
        )
      })}
    </div>
  )
}
