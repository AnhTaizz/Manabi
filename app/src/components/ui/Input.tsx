import clsx from 'clsx'
import { useState } from 'react'
import type { ComponentProps, InputHTMLAttributes, TextareaHTMLAttributes } from 'react'

const FIELD =
  'w-full rounded-lg bg-[var(--oq-surface)] px-4 py-3 text-[var(--oq-text)] ' +
  // 16px on touch devices: iOS zooms in on a focused field below that and
  // never zooms back out. Keyed on pointer type, not width, because an iPhone
  // in landscape is wider than the sm breakpoint and still does it.
  'text-base pointer-fine:text-sm ' +
  'border border-[var(--oq-line)] placeholder:text-[var(--oq-text-faint)] ' +
  'transition-colors focus:border-indigo-oq focus:outline-none ' +
  'focus:ring-2 focus:ring-indigo-oq/25'

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(FIELD, className)} {...rest} />
}

export function Select({ className, ...rest }: ComponentProps<'select'>) {
  return <select className={clsx(FIELD, 'font-semibold', className)} {...rest} />
}

/**
 * A whole-number field that leaves the text alone while it is being typed.
 * `emptyValue` applies while the field is blank and shows once focus leaves.
 */
export function NumberInput({
  value,
  onValueChange,
  emptyValue,
  min = 0,
  ...rest
}: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur' | 'type' | 'min'> & {
  value: number
  onValueChange: (value: number) => void
  emptyValue: number
  min?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      {...rest}
      type="number"
      min={min}
      value={draft ?? value}
      onChange={(e) => {
        const text = e.target.value
        setDraft(text)
        onValueChange(text === '' ? emptyValue : Math.max(min, Math.trunc(Number(text)) || 0))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

const UNDERLINE =
  'peer w-full border-b-[3px] border-[var(--oq-line)] bg-transparent pb-2 pt-3 ' +
  'text-base text-[var(--oq-text)] outline-none transition-colors ' +
  'placeholder:text-[var(--oq-text-faint)] focus:border-indigo-oq'

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(FIELD, 'resize-y', className)} {...rest} />
}

/**
 * The Quizlet-style underlined field used in the set editor: no box, just a
 * rule that turns indigo on focus with a small floating caption beneath.
 *
 * A value that arrives with line breaks gets a <textarea>: an <input> strips
 * them, so the first edit used to run the lines of a card together.
 */
export function UnderlineInput({
  caption,
  missing,
  className,
  ...rest
}: ComponentProps<'input'> & {
  caption?: string
  /** Takes the caption's place while the field still has to be filled in. */
  missing?: string
}) {
  // Settled once, or deleting the last break would swap the field being typed in.
  const [multiline] = useState(() => String(rest.value ?? '').includes('\n'))
  const field = {
    className: clsx(UNDERLINE, missing && '!border-coral-ink', className),
    'aria-invalid': missing ? true : undefined,
    ...rest,
  }
  return (
    <label className="block w-full">
      {multiline ? (
        <textarea
          rows={String(rest.value).split('\n').length}
          {...(field as unknown as ComponentProps<'textarea'>)}
        />
      ) : (
        <input {...field} />
      )}
      {(missing || caption) && (
        <span
          className={clsx(
            'mt-1.5 block text-xs font-semibold',
            missing
              ? 'text-coral-ink'
              : 'text-[var(--oq-text-faint)] peer-focus:text-indigo-ink',
          )}
        >
          {missing || caption}
        </span>
      )}
    </label>
  )
}
