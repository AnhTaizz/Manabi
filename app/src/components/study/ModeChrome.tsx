import { useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useExitStudy } from '../../hooks/useExitStudy'
import { t } from '../../i18n/vi'
import { ignoreRepeatClick } from '../../lib/repeatClick'
import { IconButton } from '../ui/Button'
import { IconClose, IconFullscreen, IconSettings } from '../ui/Icon'
import { ProgressBar } from '../ui/Progress'

interface ModeChromeProps {
  setId?: string
  title: string
  subtitle?: string
  progress?: { value: number; max: number }
  actions?: ReactNode
  onSettings?: () => void
  /** Replaces leaving straight away, for modes with unsaved work. */
  onExit?: () => void
  children: ReactNode
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.()
}

/** The chromeless full-viewport frame every study mode runs inside. */
export function ModeChrome({
  setId,
  title,
  subtitle,
  progress,
  actions,
  onSettings,
  onExit,
  children,
}: ModeChromeProps) {
  const exit = useExitStudy(setId ?? '')
  const leave = () => {
    // Also when it only asks first: a second click would answer the question.
    ignoreRepeatClick()
    ;(onExit ?? exit)()
  }

  return (
    <div className="flex min-h-screen min-h-dvh flex-col bg-[var(--oq-bg)]">
      <header className="sticky top-0 z-20 bg-[var(--oq-bg)]/90 backdrop-blur pt-safe px-safe">
        <div className="mx-auto flex h-16 short:h-12 max-w-[1100px] items-center gap-4 px-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">{title}</p>
            {subtitle && (
              <p className="truncate text-xs text-[var(--oq-text-faint)]">{subtitle}</p>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1">
            {actions}
            {onSettings && (
              <IconButton label={t.common.options} onClick={onSettings}>
                <IconSettings />
              </IconButton>
            )}
            <IconButton
              label={t.study.fullscreen}
              onClick={toggleFullscreen}
              className="max-sm:hidden"
            >
              <IconFullscreen />
            </IconButton>
            <IconButton
              label={t.study.exit}
              onClick={leave}
            >
              <IconClose />
            </IconButton>
          </div>
        </div>
        {progress && (
          <ProgressBar
            value={progress.value}
            max={progress.max}
            height="h-1"
            className="rounded-none"
          />
        )}
      </header>
      <div className="clip-x flex flex-1 flex-col px-safe pb-safe">{children}</div>
    </div>
  )
}

export function ModeLoading() {
  return <div className="min-h-screen min-h-dvh bg-[var(--oq-bg)]" />
}

export function NotEnoughTerms({ setId, need }: { setId: string; need: number }) {
  const navigate = useNavigate()
  return (
    <div className="grid min-h-screen min-h-dvh place-items-center bg-[var(--oq-bg)] px-6 text-center">
      <div>
        <p className="text-xl font-bold">{t.study.needMore(need)}</p>
        <p className="mt-2 text-sm text-[var(--oq-text-soft)]">
          {t.study.needMoreBody}
        </p>
        <button
          onClick={() => navigate(`/set/${setId}/edit`)}
          className="mt-6 rounded-lg bg-indigo-oq px-5 py-2.5 text-sm font-semibold text-white"
        >
          {t.set.edit}
        </button>
      </div>
    </div>
  )
}
