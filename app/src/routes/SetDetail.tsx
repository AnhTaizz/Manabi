import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Page } from '../components/layout/AppShell'
import { ModeTiles } from '../components/ModeTiles'
import { Button, IconButton } from '../components/ui/Button'
import { Menu } from '../components/ui/Menu'
import { Modal } from '../components/ui/Modal'
import { ShareModal } from '../components/ShareModal'
import { ProgressBar } from '../components/ui/Progress'
import { Segmented } from '../components/ui/Toggle'
import {
  IconEdit,
  IconMore,
  IconShare,
  IconSound,
  IconStar,
  IconTrash,
} from '../components/ui/Icon'
import NotFound from './NotFound'
import { useAsync } from '../hooks/useAsync'
import { deleteSet, duplicateSet, getSet, listFolders, moveSetToFolder, toggleStar } from '../store/sets'
import { loadProgress, resetProgress } from '../store/progress'
import { tallyMastery } from '../lib/scheduler'
import { download, slugify, toCsv, toExport } from '../lib/exportSet'
import { t } from '../i18n/vi'
import { speak } from '../lib/tts'

type Filter = 'all' | 'starred'

export default function SetDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>('all')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)

  const { value: set, loading, refresh } = useAsync(() => getSet(id), [id])
  const { value: progress, refresh: refreshProgress } = useAsync(() => loadProgress(id), [id])
  const { value: folders = [] } = useAsync(listFolders, [])

  const mastery = useMemo(
    () => tallyMastery(set?.terms ?? [], progress ?? new Map()),
    [set, progress],
  )

  const visibleTerms = useMemo(() => {
    if (!set) return []
    return filter === 'starred' ? set.terms.filter((t) => t.starred) : set.terms
  }, [set, filter])

  if (loading) return <Page />
  if (!set) return <NotFound />

  const starredCount = set.terms.filter((t) => t.starred).length

  return (
    <Page width="max-w-[1100px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{set.title}</h1>
          {set.description && (
            <p className="mt-2 max-w-2xl text-sm text-[var(--oq-text-soft)]">{set.description}</p>
          )}
          <p className="mt-3 text-xs font-semibold text-[var(--oq-text-faint)]">
            {t.common.cards(set.terms.length)}
            {starredCount > 0 && ` · ${t.set.starredCount(starredCount)}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton label={t.set.edit} onClick={() => navigate(`/set/${set.id}/edit`)}>
            <IconEdit />
          </IconButton>
          <Menu
            align="right"
            trigger={({ toggle }) => (
              <IconButton label={t.set.more} onClick={toggle}>
                <IconMore />
              </IconButton>
            )}
            items={[
              {
                label: t.set.share,
                icon: <IconShare width={16} height={16} />,
                onSelect: () => setShareOpen(true),
              },
              {
                label: t.set.exportJson,
                icon: <IconShare width={16} height={16} />,
                onSelect: () =>
                  download(`${slugify(set.title)}.json`, JSON.stringify(toExport(set), null, 2)),
              },
              {
                label: t.set.exportCsv,
                icon: <IconShare width={16} height={16} />,
                onSelect: () => download(`${slugify(set.title)}.csv`, toCsv(set), 'text/csv'),
              },
              {
                label: t.set.duplicate,
                onSelect: async () => {
                  const copy = await duplicateSet(set.id)
                  if (copy) navigate(`/set/${copy.id}`)
                },
              },
              {
                label: t.set.reset,
                onSelect: () => setConfirmReset(true),
              },
              {
                label: t.set.delete,
                icon: <IconTrash width={16} height={16} />,
                danger: true,
                onSelect: () => setConfirmDelete(true),
              },
            ]}
          />
        </div>
      </div>

      {mastery.total > 0 && mastery.percent > 0 && (
        <div className="mt-6 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4">
          <div className="flex items-center justify-between text-sm font-semibold">
            <span>{t.set.mastered(mastery.mastered)}</span>
            <span className="text-[var(--oq-text-faint)]">{t.set.remaining(mastery.remaining)}</span>
          </div>
          <ProgressBar className="mt-2.5" value={mastery.percent} color="var(--color-mint)" />
        </div>
      )}

      <div className="mt-8">
        <ModeTiles setId={set.id} />
      </div>

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{t.set.cardsHeading}</h2>
          {starredCount > 0 && (
            <Segmented
              value={filter}
              onChange={setFilter}
              label={t.set.filter}
              options={[
                { value: 'all', label: t.set.all },
                { value: 'starred', label: t.set.starred(starredCount) },
              ]}
            />
          )}
        </div>

        <ul className="mt-4 space-y-3">
          {visibleTerms.map((term) => (
            <li
              key={term.id}
              className="grid grid-cols-[1fr_auto] items-center gap-4 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)_auto]"
            >
              <span lang={set.termLang} className="min-w-0 break-words text-[17px] font-semibold">
                {term.term}
              </span>
              <span
                lang={set.defLang}
                className="col-span-2 min-w-0 break-words border-l-0 text-[15px] text-[var(--oq-text-soft)] sm:col-span-1 sm:border-l sm:border-[var(--oq-line)] sm:pl-5"
              >
                {term.definition}
              </span>
              <span className="flex items-center gap-1 justify-self-end">
                <IconButton
                  label={t.set.listen(term.term)}
                  size="sm"
                  onClick={() => speak(term.term, set.termLang)}
                >
                  <IconSound width={16} height={16} />
                </IconButton>
                <IconButton
                  label={term.starred ? t.set.unstar(term.term) : t.set.star(term.term)}
                  size="sm"
                  active={term.starred}
                  onClick={async () => {
                    await toggleStar(set.id, term.id)
                    refresh()
                  }}
                >
                  <IconStar width={16} height={16} filled={term.starred} />
                </IconButton>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {folders.length > 0 && (
        <label className="mt-8 block text-[13px] font-semibold text-[var(--oq-text-soft)]">
          {t.set.folder}
          <select
            value={set.folderId ?? ''}
            onChange={async (e) => {
              await moveSetToFolder(set.id, e.target.value || undefined)
              refresh()
            }}
            className="ml-2 rounded-md border border-[var(--oq-line)] bg-[var(--oq-surface)] px-2 py-1 text-base font-semibold text-[var(--oq-text)] pointer-fine:text-xs"
          >
            <option value="">{t.set.noFolder}</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <ShareModal set={set} open={shareOpen} onClose={() => setShareOpen(false)} />

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t.set.deleteTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await deleteSet(set.id)
                navigate('/library')
              }}
            >
              {t.set.deleteConfirm}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {t.set.deleteBody(set.title)}
        </p>
      </Modal>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={t.set.resetTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await resetProgress(set.id)
                setConfirmReset(false)
                refreshProgress()
              }}
            >
              {t.set.resetConfirm}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">{t.set.resetBody(set.title)}</p>
      </Modal>
    </Page>
  )
}
