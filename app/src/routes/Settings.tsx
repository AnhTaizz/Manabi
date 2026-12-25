import { useEffect, useRef, useState } from 'react'
import { Page } from '../components/layout/AppShell'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { Segmented, Toggle } from '../components/ui/Toggle'
import { useSettings } from '../store/useSettings'
import { importBackup, inspectBackup, wipeLibrary, type RestoreImpact } from '../lib/backup'
import { backupLibrary } from '../store/backup'
import { daysSinceBackup, describeLastBackup } from '../lib/backupReminder'
import {
  chooseFolder,
  forgetFolder,
  getFolderStatus,
  reconnectFolder,
  supportsFolderBackup,
  type FolderStatus,
} from '../lib/folderBackup'
import { t } from '../i18n/vi'
import { DEFAULT_REVIEW_SIZE, REVIEW_SIZES } from '../lib/types'
import {
  formatBytes,
  getStorageStatus,
  isInstalled,
  isIosBrowser,
  requestPersistentStorage,
  type StorageStatus,
} from '../lib/storage'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      <div className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5">
        {children}
      </div>
    </section>
  )
}

export default function SettingsPage() {
  const { settings, update, load } = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string; issues?: string[] } | null>(null)
  const [pendingRestore, setPendingRestore] = useState<{
    json: string
    allowPartial: boolean
    impact: RestoreImpact
  } | null>(null)
  const [pendingPartial, setPendingPartial] = useState<{
    json: string
    impact: RestoreImpact
  } | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [folder, setFolder] = useState<FolderStatus | null>(null)
  // Captured once: reading the clock during render makes the output unstable.
  const [renderedAt] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    void Promise.all([getStorageStatus(), getFolderStatus()]).then(([status, folderStatus]) => {
      if (!alive) return
      setStorage(status)
      setFolder(folderStatus)
    })
    return () => {
      alive = false
    }
  }, [])

  const executeRestore = async (json: string, allowPartial = false) => {
    setMessage(null)
    setPendingRestore(null)
    setPendingPartial(null)
    try {
      const result = await importBackup(json, { allowPartial })
      setMessage(
        result.ok
          ? { tone: 'ok', text: t.settings.restored(result.sets, result.banks, result.skipped) }
          : { tone: 'bad', text: result.error, issues: result.issues },
      )
      if (result.ok) await load()
    } catch {
      setMessage({ tone: 'bad', text: t.backup.failed })
    }
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setMessage(null)
    setPendingRestore(null)
    setPendingPartial(null)
    try {
      const json = await file.text()
      const inspection = await inspectBackup(json)
      if (!inspection.ok) {
        setMessage({ tone: 'bad', text: inspection.error, issues: inspection.issues })
        if (inspection.canPartialRecover && inspection.partialImpact) {
          setPendingPartial({ json, impact: inspection.partialImpact })
        }
        return
      }
      if (inspection.replacingSets > 0 || inspection.replacingBanks.length > 0) {
        setPendingRestore({ json, allowPartial: false, impact: inspection })
        return
      }
      await executeRestore(json, false)
    } catch {
      setMessage({ tone: 'bad', text: t.backup.failed })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <Page width="max-w-2xl">
      <h1 className="text-2xl font-bold sm:text-3xl">{t.settings.title}</h1>

      <Section title={t.settings.appearance}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
          <span className="text-sm font-semibold">{t.settings.theme}</span>
          <Segmented
            value={settings.theme}
            label={t.settings.theme}
            onChange={(theme) => void update({ theme })}
            options={[
              { value: 'light', label: t.settings.light },
              { value: 'dark', label: t.settings.dark },
              { value: 'system', label: t.settings.system },
            ]}
          />
        </div>
      </Section>

      <Section title={t.settings.studying}>
        <div className="divide-y divide-[var(--oq-line)]">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-sm font-semibold">{t.settings.front}</span>
              <span className="block text-[13px] text-[var(--oq-text-soft)]">
                {t.settings.frontHint}
              </span>
            </span>
            <Segmented
              value={settings.promptSide}
              label={t.settings.front}
              onChange={(promptSide) => void update({ promptSide })}
              options={[
                { value: 'term', label: t.common.term },
                { value: 'definition', label: t.common.definition },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-sm font-semibold">{t.review.size}</span>
              <span className="block text-[13px] text-[var(--oq-text-soft)]">
                {t.review.sizeHint}
              </span>
            </span>
            <Segmented
              value={String(settings.reviewSize ?? DEFAULT_REVIEW_SIZE)}
              label={t.review.size}
              onChange={(value) => void update({ reviewSize: Number(value) })}
              options={REVIEW_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            />
          </div>
          <Toggle
            label={t.common.forgiveTypos}
            hint={t.common.forgiveTyposHint}
            checked={settings.typoTolerance}
            onChange={(typoTolerance) => void update({ typoTolerance })}
          />
          <Toggle
            label={t.common.retypeOnMiss}
            hint={t.common.retypeOnMissHint}
            checked={settings.retypeOnMiss}
            onChange={(retypeOnMiss) => void update({ retypeOnMiss })}
          />
          <Toggle
            label={t.settings.readAloud}
            hint={t.settings.readAloudHint}
            checked={settings.ttsEnabled}
            onChange={(ttsEnabled) => void update({ ttsEnabled })}
          />
          <Toggle
            label={t.settings.shuffle}
            checked={settings.shuffleDefault}
            onChange={(shuffleDefault) => void update({ shuffleDefault })}
          />
        </div>
      </Section>

      <Section title={t.settings.data}>
        <div className="divide-y divide-[var(--oq-line)]">
          <p className="py-4 text-[13px] text-[var(--oq-text-soft)]">{t.settings.dataWhere}</p>
          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-sm font-semibold">{t.settings.backup}</span>
              <span className="block text-[13px] text-[var(--oq-text-soft)]">
                {t.settings.backupHint(
                  describeLastBackup(daysSinceBackup(settings.lastBackupAt, renderedAt)),
                )}
              </span>
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await backupLibrary()
                await update({ lastBackupAt: Date.now() })
              }}
            >
              {t.settings.backupAction}
            </Button>
          </div>

          <Toggle
            label={t.settings.remind}
            checked={settings.backupReminderDays > 0}
            onChange={(on) => void update({ backupReminderDays: on ? 7 : 0 })}
          />

          {supportsFolderBackup() && folder && folder.state !== 'unsupported' && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-4">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block text-sm font-semibold">
                  {t.settings.folder}
                </span>
                <span className="block text-[13px] text-[var(--oq-text-soft)]">
                  {folder.state === 'on'
                    ? t.settings.folderOn(folder.name ?? '')
                    : folder.state === 'needs-permission'
                      ? t.settings.folderPermission(folder.name ?? '')
                      : t.settings.folderOff}
                </span>
              </span>
              <span className="flex gap-2">
                {folder.state === 'needs-permission' && (
                  <Button size="sm" onClick={async () => setFolder(await reconnectFolder())}>
                    {t.settings.folderReconnect}
                  </Button>
                )}
                {folder.state === 'off' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => setFolder(await chooseFolder())}
                  >
                    {t.settings.folderChoose}
                  </Button>
                )}
                {folder.state === 'on' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await forgetFolder()
                      setFolder(await getFolderStatus())
                    }}
                  >
                    {t.settings.folderStop}
                  </Button>
                )}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-sm font-semibold">{t.settings.restore}</span>
              <span className="block text-[13px] text-[var(--oq-text-soft)]">
                {t.settings.restoreHint}
              </span>
            </span>
            {/* The browser's own file control speaks the browser's language and
                cannot be styled, so it sits behind a normal button. */}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              aria-label={t.settings.restoreField}
              tabIndex={-1}
              onChange={(e) => void onFile(e.target.files?.[0])}
              className="sr-only"
            />
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              {t.settings.restoreAction}
            </Button>
          </div>

      {message && (
        <div
          role="status"
          className={
            'my-4 rounded-lg px-4 py-3 text-sm font-semibold ' +
            (message.tone === 'ok'
              ? 'bg-mint-soft text-mint-ink'
              : 'bg-coral-soft text-coral-ink')
          }
        >
          <p>{message.text}</p>
          {message.issues && message.issues.filter((i) => i !== message.text).length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs font-normal">
              {message.issues
                .filter((i) => i !== message.text)
                .slice(0, 5)
                .map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
            </ul>
          )}
          {pendingPartial && (
            <div className="mt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (
                    pendingPartial.impact.replacingSets > 0 ||
                    pendingPartial.impact.replacingBanks.length > 0
                  ) {
                    setPendingRestore({
                      json: pendingPartial.json,
                      allowPartial: true,
                      impact: pendingPartial.impact,
                    })
                  } else {
                    void executeRestore(pendingPartial.json, true)
                  }
                }}
              >
                {t.backup.partialRecoverAction}
              </Button>
            </div>
          )}
        </div>
      )}

      <Modal
        open={pendingRestore !== null}
        onClose={() => setPendingRestore(null)}
        title={t.backup.confirmRestoreTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingRestore(null)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() =>
                pendingRestore && void executeRestore(pendingRestore.json, pendingRestore.allowPartial)
              }
            >
              {t.backup.confirmRestoreAction}
            </Button>
          </>
        }
      >
        {pendingRestore && (
          <div className="space-y-3 text-sm text-[var(--oq-text-soft)]">
            {pendingRestore.allowPartial && pendingRestore.impact.skippedBanks.length > 0 && (
              <p className="rounded-lg bg-lemon-soft px-3 py-2 text-xs font-semibold text-lemon-ink">
                Ngân hàng bị hỏng sẽ được bỏ qua và giữ nguyên trên máy:{' '}
                {pendingRestore.impact.skippedBanks.join(', ')}.
              </p>
            )}
            <p>
              Bản sao lưu sẽ thay thế{' '}
              <strong>{pendingRestore.impact.replacingSets} bộ thẻ</strong> và{' '}
              <strong>{pendingRestore.impact.replacingBanks.length} ngân hàng đề</strong> đang có
              trên thiết bị này.
            </p>
            {pendingRestore.impact.replacingSetDetails.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs">
                {pendingRestore.impact.replacingSetDetails.map((s) => (
                  <li key={s.id}>
                    Bộ thẻ <strong>{s.title}</strong>: hiện có {s.existingCount} thẻ → bản sao lưu có{' '}
                    {s.incomingCount} thẻ
                    {s.isOlder && ' (cũ hơn bản hiện tại trên máy)'}
                  </li>
                ))}
              </ul>
            )}
            {pendingRestore.impact.replacingBanks.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs">
                {pendingRestore.impact.replacingBanks.map((b) => (
                  <li key={b.id}>
                    Ngân hàng <strong>{b.title}</strong>: hiện có {b.existingCount} câu → bản sao lưu có{' '}
                    {b.incomingCount} câu
                    {b.isOlder && ' (cũ hơn bản hiện tại trên máy)'}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Modal>

          {storage && storage.durability !== 'unsupported' && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-4">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block text-sm font-semibold">
                  {storage.durability === 'persistent'
                    ? t.settings.protectedTitle
                    : t.settings.unprotectedTitle}
                </span>
                <span className="block text-[13px] text-[var(--oq-text-soft)]">
                  {storage.durability === 'persistent'
                    ? t.settings.protectedBody
                    : t.settings.unprotectedBody}
                  {storage.usage !== undefined && t.settings.usage(formatBytes(storage.usage).replace('.', ','))}
                </span>
              </span>
              {storage.durability === 'best-effort' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await requestPersistentStorage()
                    setStorage(await getStorageStatus())
                  }}
                >
                  {t.settings.askProtect}
                </Button>
              )}
            </div>
          )}

          {isIosBrowser() && !isInstalled() && (
            <div className="py-4">
              <p className="text-sm font-semibold text-lemon-ink">
                {t.settings.iosTitle}
              </p>
              <p className="mt-1 text-[13px] text-[var(--oq-text-soft)]">
                {t.settings.iosBody}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-sm font-semibold">{t.settings.wipe}</span>
              <span className="block text-[13px] text-[var(--oq-text-soft)]">
                {t.settings.wipeHint}
              </span>
            </span>
            <Button variant="danger" size="sm" onClick={() => setConfirmWipe(true)}>
              {t.settings.wipeAction}
            </Button>
          </div>
        </div>
      </Section>

      <p className="mt-10 text-center text-[13px] text-[var(--oq-text-soft)]">
        {t.settings.credit}
      </p>

      <Modal
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title={t.settings.wipeTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmWipe(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await wipeLibrary()
                setConfirmWipe(false)
                setMessage({ tone: 'ok', text: t.settings.wiped })
              }}
            >
              {t.settings.wipeConfirm}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {t.settings.wipeBody}
        </p>
      </Modal>
    </Page>
  )
}
