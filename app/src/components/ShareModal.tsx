import { useEffect, useState } from 'react'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import { t } from '../i18n/vi'
import { MAX_LINK_LENGTH, buildShareLink } from '../lib/shareLink'
import type { StudySet } from '../lib/types'

export function ShareModal({
  set,
  open,
  onClose,
}: {
  set: StudySet
  open: boolean
  onClose: () => void
}) {
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    // Building the link is async work against an external API (compression),
    // which is what an effect is for; the reset rides along with it.
    // oxlint-disable-next-line react/set-state-in-effect
    setCopied(null)
    void buildShareLink(set, window.location.origin, import.meta.env.BASE_URL).then((built) => {
      if (alive) setLink(built)
    })
    return () => {
      alive = false
    }
  }, [open, set])

  const tooLong = link !== null && link.length > MAX_LINK_LENGTH

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.share.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t.common.close}
          </Button>
          <Button
            disabled={!link || tooLong}
            onClick={async () => {
              if (!link) return
              try {
                await navigator.clipboard.writeText(link)
                setCopied('yes')
              } catch {
                setCopied('failed')
              }
            }}
          >
            {copied === 'yes' ? t.share.copied : t.share.copy}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--oq-text-soft)]">
        {t.share.body}
      </p>

      {tooLong ? (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink"
        >
          {t.share.tooLong}
        </p>
      ) : (
        <textarea
          readOnly
          value={link ?? t.share.building}
          aria-label={t.share.field}
          rows={4}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-4 w-full rounded-lg border border-[var(--oq-line)] bg-[var(--oq-bg)] px-4 py-3 font-mono text-xs"
        />
      )}
      {copied === 'failed' && (
        <p role="alert" className="mt-3 text-sm font-semibold text-coral-ink">
          {t.share.copyFailed}
        </p>
      )}
    </Modal>
  )
}
