import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Page } from '../components/layout/AppShell'
import { ModeTiles } from '../components/ModeTiles'
import { Button, ButtonLink, IconButton } from '../components/ui/Button'
import { Menu } from '../components/ui/Menu'
import { Modal } from '../components/ui/Modal'
import { ShareModal } from '../components/ShareModal'
import { ProgressBar } from '../components/ui/Progress'
import { Segmented } from '../components/ui/Toggle'
import {
  IconEdit,
  IconInfo,
  IconMore,
  IconShare,
  IconSound,
  IconStar,
  IconTrash,
} from '../components/ui/Icon'
import NotFound from './NotFound'
import { useAsync } from '../hooks/useAsync'
import { FROM_SET } from '../hooks/useExitStudy'
import { deleteSet, duplicateSet, getSet, listFolders, moveSetToFolder, toggleStar } from '../store/sets'
import { loadProgress, resetProgress } from '../store/progress'
import { isComplete } from '../lib/complete'
import { tallyMastery } from '../lib/scheduler'
import { countAnswered, readTest } from '../lib/testSession'
import { download, slugify, toCsv, toExport } from '../lib/exportSet'
import { ReadingLine } from '../components/study/Reading'
import { readingSide, spokenText } from '../lib/reading'
import { useNoVoice } from '../hooks/useNoVoice'
import { readDraft, readImport } from '../lib/draft'
import { t } from '../i18n/vi'
import { languageName, speak } from '../lib/tts'

/** Tells the editor to go to the first card that needs a side. */
const FILL_IN = { fillIn: true }

type Filter = 'all' | 'starred'

export default function SetDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>('all')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [explained, setExplained] = useState(false)

  const { value: set, loading, refresh } = useAsync(() => getSet(id), [id])
  const { value: progress, refresh: refreshProgress } = useAsync(() => loadProgress(id), [id])
  const { value: folders = [] } = useAsync(listFolders, [])

  const mastery = useMemo(
    () => tallyMastery(set?.terms.filter(isComplete) ?? [], progress ?? new Map()),
    [set, progress],
  )

  // The same check the test itself makes, so this never offers what it cannot open.
  const unfinished = useMemo(() => set && readTest(set.id, set.terms.filter(isComplete)), [set])

  const unsaved = useMemo(
    () => Boolean(set && (readDraft(set.id) || readImport(set.id)?.text.trim())),
    [set],
  )
  const noVoice = useNoVoice(set?.termLang)

  const visibleTerms = useMemo(() => {
    if (!set) return []
    return filter === 'starred' ? set.terms.filter((t) => t.starred) : set.terms
  }, [set, filter])

  if (loading) return <Page />
  if (!set) return <NotFound />

  const starredCount = set.terms.filter((t) => t.starred).length
  const incomplete = set.terms.length - mastery.total
  const started = mastery.mastered + mastery.learning + mastery.known > 0

  return (
    <Page width="max-w-[1100px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight wrap-anywhere sm:text-3xl">{set.title}</h1>
          {set.description && (
            <p className="mt-2 max-w-2xl text-sm text-[var(--oq-text-soft)]">{set.description}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-[var(--oq-text-faint)]">
            <p>
              {t.common.cards(set.terms.length)}
              {starredCount > 0 && ` · ${t.set.starredCount(starredCount)}`}
            </p>
            {folders.length > 0 && (
              <label className="flex max-w-full items-center text-[var(--oq-text-soft)]">
                {t.set.folder}
                <select
                  value={set.folderId ?? ''}
                  onChange={async (e) => {
                    await moveSetToFolder(set.id, e.target.value || undefined)
                    refresh()
                  }}
                  className="ml-2 min-h-10 min-w-0 max-w-56 rounded-md border border-[var(--oq-line)] bg-[var(--oq-surface)] px-2 py-1 text-base font-semibold text-[var(--oq-text)] pointer-fine:min-h-0 pointer-fine:text-xs"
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
          </div>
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

      {incomplete > 0 && (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-lemon-soft px-4 py-2.5 text-sm font-semibold text-lemon-ink"
        >
          <span className="min-w-0 flex-1 basis-60">{t.set.incomplete(incomplete)}</span>
          <ButtonLink
            to={`/set/${set.id}/edit`}
            state={FILL_IN}
            variant="secondary"
            size="sm"
          >
            {t.set.fillIn}
          </ButtonLink>
        </div>
      )}

      {mastery.total > 0 && started && (
        <div className="mt-5 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-3">
          <div className="flex items-center gap-x-4 text-sm font-semibold">
            <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
              <span>{t.home.masteredOf(mastery.mastered, mastery.total)}</span>
              <span className="text-[var(--oq-text-soft)]">
              {[
                mastery.learning > 0 && t.common.learningN(mastery.learning),
                mastery.known > 0 && mastery.remaining > 0 && t.common.knownN(mastery.known),
              ]
                .filter(Boolean)
                .join(' · ')}
              </span>
            </span>
            <IconButton
              label={t.set.whatIsMastered}
              size="sm"
              aria-expanded={explained}
              aria-controls="mastered-means"
              onClick={() => setExplained((shown) => !shown)}
              className="-my-2 -mr-2 shrink-0"
            >
              <IconInfo width={18} height={18} />
            </IconButton>
          </div>
          <ProgressBar className="mt-2" value={mastery.percent} color="var(--color-mint)" />
          <p
            id="mastered-means"
            hidden={!explained}
            className="mt-2.5 text-[13px] text-[var(--oq-text-soft)]"
          >
            {t.set.masteredMeans}
          </p>
        </div>
      )}

      {unsaved && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-indigo-soft px-4 py-1.5 text-sm font-semibold">
          {t.set.unsavedEdit}
          <ButtonLink to={`/set/${set.id}/edit`} variant="ghost" size="sm">
            {t.set.resumeEdit}
          </ButtonLink>
        </div>
      )}

      {unfinished && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-indigo-soft px-4 py-1.5 text-sm font-semibold">
          {t.set.unfinishedTest(countAnswered(unfinished), unfinished.questions.length)}
          <ButtonLink to={`/set/${set.id}/test`} state={FROM_SET} variant="ghost" size="sm">
            {t.set.resumeTest}
          </ButtonLink>
        </div>
      )}

      <div className="mt-6">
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

        {noVoice && (
          <p className="mt-3 text-[13px] text-[var(--oq-text-soft)]">
            {t.set.noVoice(languageName(set.termLang))}
          </p>
        )}

        <ul className="mt-4 space-y-3">
          {visibleTerms.map((term) => (
            <li
              key={term.id}
              className="grid grid-cols-[1fr_auto] items-center gap-4 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)_auto]"
            >
              <span lang={set.termLang} className="min-w-0 whitespace-pre-line break-words text-[17px] font-semibold">
                {term.term || <span className="text-lemon-ink">{t.import.noTerm}</span>}
                {readingSide(set) === 'term' && <ReadingLine set={set} term={term} />}
              </span>
              <span
                lang={set.defLang}
                className="col-span-2 min-w-0 whitespace-pre-line break-words border-l-0 text-[15px] text-[var(--oq-text-soft)] sm:col-span-1 sm:border-l sm:border-[var(--oq-line)] sm:pl-5"
              >
                {term.definition || (
                  <span className="font-semibold text-lemon-ink">{t.import.noDefinition}</span>
                )}
                {readingSide(set) === 'definition' && <ReadingLine set={set} term={term} />}
              </span>
              <span className="flex items-center gap-1 justify-self-end">
                <IconButton
                  label={t.set.listen(term.term)}
                  size="sm"
                  onClick={() => speak(spokenText(set, term, 'term'), set.termLang)}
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
