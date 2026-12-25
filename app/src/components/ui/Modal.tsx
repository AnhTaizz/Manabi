import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../i18n/vi'
import { IconClose } from './Icon'
import { IconButton } from './Button'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
  /** Stays in view above the footer, for what must be read before acting. */
  notice?: ReactNode
  footer?: ReactNode
  width?: string
}

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, summary, [tabindex="0"]'

export function Modal({
  open,
  onClose,
  title,
  children,
  notice,
  footer,
  width = 'max-w-lg',
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)

  // Focus moves in on open, stays in while open, and goes back on close.
  // Without this Tab walked the page behind the dialog.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement
    const dialog = dialogRef.current
    const target = dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog
    target?.focus()

    const onTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !dialogRef.current) return
      const stops = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const first = stops[0]
      const last = stops[stops.length - 1]
      const active = document.activeElement
      const outside = !dialogRef.current.contains(active) || active === dialogRef.current
      if (e.shiftKey ? outside || active === first : outside || active === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first)?.focus()
      }
    }
    window.addEventListener('keydown', onTab)
    return () => {
      window.removeEventListener('keydown', onTab)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="oq-inset-pad fixed inset-x-0 top-0 z-50 flex h-[100dvh] items-center justify-center">
          <motion.div
            className="absolute inset-0 bg-black/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
          />
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            /*
             * Cap the dialog to the overlay's content box and scroll the body,
             * not the page: a tall dialog (the import preview, say) used to run
             * past the bottom of a phone screen and take its footer buttons
             * with it, leaving no way to confirm. `max-h-full` inherits the
             * overlay's safe-area padding, so the cap accounts for the notch
             * and the home indicator without repeating the arithmetic.
             */
            className={`relative flex max-h-full w-full ${width} flex-col oq-card oq-shadow-lg overflow-hidden tiny:overflow-y-auto tiny:scroll-pb-20 outline-none`}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            {title && (
              <header className="flex shrink-0 items-center justify-between border-b border-[var(--oq-line)] px-6 py-4 short:py-1">
                <h2 className="text-lg font-bold">{title}</h2>
                <IconButton label={t.common.close} onClick={onClose}>
                  <IconClose />
                </IconButton>
              </header>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 short:py-3 tiny:flex-none tiny:overflow-visible">{children}</div>
            {/* Where the whole dialog scrolls the notice stays in view too, beside the
                buttons: above them it covered the field being typed in. */}
            <div className="shrink-0 bg-[var(--oq-surface)] tiny:sticky tiny:bottom-0 tiny:flex">
              {notice && <div className="tiny:grid tiny:min-w-0 tiny:flex-1">{notice}</div>}
              {footer && (
                <footer className="flex flex-wrap justify-end tiny:ml-auto gap-3 border-t border-[var(--oq-line)] bg-[var(--oq-surface)] px-6 py-4 short:pb-2.5 short:pt-1.5">
                  {footer}
                </footer>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
