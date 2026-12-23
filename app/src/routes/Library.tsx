import { useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Page } from '../components/layout/AppShell'
import { EmptyState, SetCard, SetCardGrid } from '../components/SetCard'
import { Button, ButtonLink, IconButton } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { Segmented } from '../components/ui/Toggle'
import { IconClose, IconFolder, IconSearch, IconTrash } from '../components/ui/Icon'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n/vi'
import { filterSets } from '../lib/search'
import { listActivity } from '../store/activity'
import { createFolder, deleteFolder, listFolders } from '../store/sets'
import type { Folder } from '../lib/types'

type Tab = 'sets' | 'folders'

export default function Library() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>('sets')
  const [newFolder, setNewFolder] = useState('')
  const [folderModal, setFolderModal] = useState(false)

  const query = params.get('q') ?? ''
  const wantedFolder = params.get('folder')
  const { state } = useLocation()
  const openedToSearch = (state as { search?: boolean } | null)?.search === true
  const [deleting, setDeleting] = useState<Folder | null>(null)
  const { value: activity = [], loading } = useAsync(listActivity, [])
  const { value: loadedFolders, refresh: refreshFolders } = useAsync(listFolders, [])
  const folders = loadedFolders ?? []
  // A deleted folder filters nothing, or the library would look half empty.
  const folderId = folders.some((f) => f.id === wantedFolder) ? wantedFolder : null

  const filtered = useMemo(() => {
    const matching = new Set(
      filterSets(
        activity.map((a) => a.set),
        query,
      ),
    )
    return activity.filter(
      (a) => matching.has(a.set) && (!folderId || a.set.folderId === folderId),
    )
  }, [activity, query, folderId])

  const setQuery = (q: string) =>
    setParams({ ...(folderId && { folder: folderId }), ...(q && { q }) }, { replace: true })

  const folderName = (id?: string) => folders.find((f) => f.id === id)?.name

  const addFolder = async () => {
    if (!newFolder.trim()) return
    await createFolder(newFolder)
    setNewFolder('')
    setFolderModal(false)
    refreshFolders()
  }

  return (
    <Page width="max-w-[1200px]">
      <h1 className="text-2xl font-bold sm:text-3xl">{t.library.title}</h1>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Segmented
          value={tab}
          onChange={setTab}
          label={t.library.view}
          options={[
            { value: 'sets', label: `${t.library.sets}${activity.length ? ` (${activity.length})` : ''}` },
            { value: 'folders', label: `${t.library.folders}${folders.length ? ` (${folders.length})` : ''}` },
          ]}
        />
        {tab === 'sets' && (
          <div role="search" className="relative min-w-60 flex-1 sm:max-w-md">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--oq-text-faint)]" />
            <Input
              data-search
              type="search"
              value={query}
              autoFocus={openedToSearch}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.library.filterPlaceholder}
              aria-label={t.library.filterLabel}
              className="!py-2.5 pl-11"
            />
          </div>
        )}
        {tab === 'sets' && folderId && folderName(folderId) && (
          <Button
            variant="secondary"
            size="sm"
            className="max-w-full"
            aria-label={t.library.allSets(folderName(folderId)!)}
            icon={<IconFolder width={16} height={16} className="shrink-0" />}
            iconRight={<IconClose width={14} height={14} className="shrink-0" />}
            onClick={() => setParams(query ? { q: query } : {})}
          >
            <span className="truncate">{folderName(folderId)}</span>
          </Button>
        )}
        {tab === 'folders' && (
          <Button variant="secondary" size="sm" onClick={() => setFolderModal(true)}>
            {t.library.newFolder}
          </Button>
        )}
      </div>

      <div className="mt-8">
        {tab === 'sets' &&
          (loading || !loadedFolders ? null : filtered.length === 0 ? (
            <EmptyState
              title={
                query ? t.library.noMatch : folderId ? t.library.folderEmpty : t.library.empty
              }
              body={
                query
                  ? t.library.noMatchBody
                  : folderId
                    ? t.library.folderEmptyBody
                    : t.library.emptyBody
              }
              action={
                query ? (
                  <Button variant="secondary" onClick={() => setQuery('')}>
                    {t.library.clearFilter}
                  </Button>
                ) : folderId ? undefined : (
                  <>
                    <ButtonLink to="/create?import=1">{t.home.importData}</ButtonLink>
                    <ButtonLink to="/create" variant="secondary">
                      {t.home.typeCards}
                    </ButtonLink>
                  </>
                )
              }
            />
          ) : (
            <SetCardGrid>
              {filtered.map((a) => (
                <SetCard key={a.set.id} activity={a} folderName={folderName(a.set.folderId)} />
              ))}
            </SetCardGrid>
          ))}

        {tab === 'folders' &&
          (folders.length === 0 ? (
            <EmptyState
              title={t.library.noFolders}
              body={t.library.noFoldersBody}
              action={<Button onClick={() => setFolderModal(true)}>{t.library.newFolder}</Button>}
            />
          ) : (
            <ul className="space-y-3">
              {folders.map((folder) => {
                const owned = activity.filter((a) => a.set.folderId === folder.id)
                return (
                  <li
                    key={folder.id}
                    className="flex items-center gap-4 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4"
                  >
                    <Link
                      to={`/library?folder=${folder.id}`}
                      onClick={() => setTab('sets')}
                      className="flex min-w-0 flex-1 items-center gap-4"
                    >
                      <IconFolder className="shrink-0 text-indigo-ink" />
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{folder.name}</span>
                        <span className="block text-xs text-[var(--oq-text-faint)]">
                          {t.common.sets(owned.length)}
                        </span>
                      </span>
                    </Link>
                    <IconButton
                      label={t.library.deleteFolder(folder.name)}
                      onClick={() => setDeleting(folder)}
                    >
                      <IconTrash width={18} height={18} />
                    </IconButton>
                  </li>
                )
              })}
            </ul>
          ))}
      </div>

      <Modal
        open={folderModal}
        onClose={() => setFolderModal(false)}
        title={t.library.newFolder}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFolderModal(false)}>
              {t.common.cancel}
            </Button>
            <Button onClick={addFolder} disabled={!newFolder.trim()}>
              {t.library.create}
            </Button>
          </>
        }
      >
        <Input
          autoFocus
          value={newFolder}
          onChange={(e) => setNewFolder(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addFolder()}
          placeholder={t.library.folderName}
          aria-label={t.library.folderName}
        />
      </Modal>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t.library.deleteFolderTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (deleting) await deleteFolder(deleting.id)
                setDeleting(null)
                refreshFolders()
              }}
            >
              {t.library.deleteFolderConfirm}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {deleting && t.library.deleteFolderBody(deleting.name)}
        </p>
      </Modal>
    </Page>
  )
}
