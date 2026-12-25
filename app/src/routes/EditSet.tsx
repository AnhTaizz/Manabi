import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react'
import { Page } from '../components/layout/AppShell'
import { Button, IconButton } from '../components/ui/Button'
import { IconClose, IconPlus, IconShuffle, IconTrash } from '../components/ui/Icon'
import { Textarea, UnderlineInput } from '../components/ui/Input'
import { ImportModal } from '../components/ImportModal'
import { t } from '../i18n/vi'
import { isComplete } from '../lib/complete'
import {
  clearDraft,
  moveImport,
  readDraft,
  writeDraft,
  type Draft,
  type LanguagesChosen,
} from '../lib/draft'
import { guessLanguage, suggestLanguage } from '../lib/language'
import { readingSide } from '../lib/reading'
import { blankSet, blankTerm, getSet, saveSet } from '../store/sets'
import { LANGUAGES } from '../lib/tts'
import type { StudySet, Term } from '../lib/types'

function LanguageSelect({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (value: string) => void
  label: string
}) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[var(--oq-text-soft)]">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="touch-target rounded-md border border-[var(--oq-line)] bg-[var(--oq-surface)] px-2 py-1 text-base font-semibold text-[var(--oq-text)] pointer-fine:text-[13px]"
      >
        {LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
    </label>
  )
}

type Side = keyof LanguagesChosen

const fieldId = (termId: string, side: Side) => `${side}-${termId}`
const removeId = (termId: string) => `remove-${termId}`

const isBlank = (term: Term) => !term.term.trim() && !term.definition.trim() && !term.reading?.trim()

/** The field to fill in on the first of these cards that lacks a side. */
function missingField(terms: readonly Term[]): string | null {
  const term = terms.find((term) => !isComplete(term) && !isBlank(term))
  return term ? fieldId(term.id, term.term.trim() ? 'definition' : 'term') : null
}

interface RowActions {
  change: (termId: string, changes: Partial<Term>) => void
  remove: (termId: string) => void
  enter: (termId: string, side: Side) => void
  reorder: (termIds: string[]) => void
}

/** The cards by id, for each row to follow its own. */
function createTermStore() {
  let byId: ReadonlyMap<string, Term> = new Map()
  const listeners = new Set<() => void>()
  return {
    get: (termId: string) => byId.get(termId),
    set: (terms: readonly Term[]) => {
      byId = new Map(terms.map((term) => [term.id, term]))
      for (const listener of listeners) listener()
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}
type TermStore = ReturnType<typeof createTermStore>

function CardRow({
  term: given,
  store,
  index,
  only,
  termLang,
  defLang,
  readingLang,
  flagged,
  autoFocus,
  withReading,
  actions,
}: {
  /** As it was when the list was drawn. The store has what was typed since. */
  term: Term
  store: TermStore
  index: number
  /** The last card left cannot be removed. */
  only: boolean
  termLang: string
  defLang: string
  readingLang: string
  /** It arrived without one of its sides, so say which. */
  flagged: boolean
  autoFocus: boolean
  withReading: boolean
  /** The same object for as long as the editor is open. */
  actions: RowActions
}) {
  const term = useSyncExternalStore(store.subscribe, () => store.get(given.id)) ?? given
  const onChange = (changes: Partial<Term>) => actions.change(term.id, changes)
  const enter = (side: Side) => (e: KeyboardEvent) => {
    // In a side with several lines Enter is one more line.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    if (!(e.target instanceof HTMLTextAreaElement)) actions.enter(term.id, side)
  }
  // Dragging starts from the handle only. With the whole card draggable, a
  // finger on the list moved cards instead of scrolling the page.
  const drag = useDragControls()
  return (
    <Reorder.Item
      value={term.id}
      dragListener={false}
      dragControls={drag}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0 }}
      transition={{ duration: 0.18 }}
      className="scroll-my-32 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--oq-line)] pl-2 pr-3">
        <span
          title={t.editor.dragHint}
          onPointerDown={(e) => drag.start(e)}
          className="flex cursor-grab touch-none select-none items-center gap-2 px-3 py-3 text-sm font-bold text-[var(--oq-text-soft)] active:cursor-grabbing"
        >
          <span aria-hidden className="text-[var(--oq-text-faint)]">
            ⠿
          </span>
          {index + 1}
        </span>
        <IconButton
          id={removeId(term.id)}
          label={t.editor.removeCard(index + 1)}
          size="sm"
          onClick={() => actions.remove(term.id)}
          disabled={only}
        >
          <IconTrash width={16} height={16} />
        </IconButton>
      </div>
      <div className="grid gap-5 px-5 py-4 sm:grid-cols-2 sm:gap-6">
        <UnderlineInput
          id={fieldId(term.id, 'term')}
          value={term.term}
          lang={termLang}
          autoFocus={autoFocus}
          onChange={(e) => onChange({ term: e.target.value })}
          onKeyDown={enter('term')}
          caption={t.common.term}
          missing={flagged && !term.term.trim() ? t.import.noTerm : undefined}
          placeholder={t.editor.termPlaceholder}
          aria-label={t.editor.termN(index + 1)}
        />
        <UnderlineInput
          id={fieldId(term.id, 'definition')}
          value={term.definition}
          lang={defLang}
          onChange={(e) => onChange({ definition: e.target.value })}
          onKeyDown={enter('definition')}
          caption={t.common.definition}
          missing={flagged && !term.definition.trim() ? t.import.noDefinition : undefined}
          placeholder={t.editor.definitionPlaceholder}
          aria-label={t.editor.definitionN(index + 1)}
        />
        {withReading && (
          <UnderlineInput
            value={term.reading ?? ''}
            lang={readingLang}
            onChange={(e) => onChange({ reading: e.target.value })}
            onKeyDown={enter('definition')}
            caption={t.common.reading}
            placeholder={t.editor.readingPlaceholder}
            aria-label={t.editor.readingN(index + 1)}
          />
        )}
      </div>
    </Reorder.Item>
  )
}

interface CardListProps {
  terms: Term[]
  store: TermStore
  termLang: string
  defLang: string
  readingLang: string
  flagged: ReadonlySet<string>
  addedId: string
  withReading: boolean
  actions: RowActions
}

/**
 * Drawn again when cards come, go or move, but not for what is typed in one:
 * with hundreds of cards, that made every key lag. Rows follow the store for that.
 */
const CardList = memo(
  function CardList({ terms, addedId, flagged, actions, ...shared }: CardListProps) {
    return (
      <Reorder.Group
        axis="y"
        values={terms.map((term) => term.id)}
        onReorder={actions.reorder}
        className="mt-6 space-y-3"
      >
        <AnimatePresence initial={false}>
          {terms.map((term, index) => (
            <CardRow
              key={term.id}
              term={term}
              index={index}
              only={terms.length <= 1}
              flagged={flagged.has(term.id)}
              autoFocus={term.id === addedId}
              actions={actions}
              {...shared}
            />
          ))}
        </AnimatePresence>
      </Reorder.Group>
    )
  },
  ({ terms: before, ...prev }, { terms: after, ...next }) =>
    before.length === after.length &&
    before.every((term, i) => term.id === after[i].id) &&
    (Object.keys(next) as (keyof typeof next)[]).every((key) => prev[key] === next[key]),
)

/** What the rows need, kept the same from one render of the editor to the next. */
function useRows(terms: readonly Term[], handlers: RowActions) {
  const latest = useRef(handlers)
  const [store] = useState(createTermStore)
  const [actions] = useState<RowActions>(() => ({
    change: (termId, changes) => latest.current.change(termId, changes),
    remove: (termId) => latest.current.remove(termId),
    enter: (termId, side) => latest.current.enter(termId, side),
    reorder: (termIds) => latest.current.reorder(termIds),
  }))
  useLayoutEffect(() => {
    latest.current = handlers
  })
  // Before the browser paints, so a field never shows less than what was typed.
  useLayoutEffect(() => store.set(terms), [store, terms])
  return { store, actions }
}

function Cards({
  set,
  handlers,
  ...rest
}: { set: StudySet; handlers: RowActions } & Pick<
  CardListProps,
  'flagged' | 'addedId' | 'withReading'
>) {
  return (
    <CardList
      terms={set.terms}
      termLang={set.termLang}
      defLang={set.defLang}
      readingLang={set[LANGUAGE_KEY[readingSide(set)]]}
      {...useRows(set.terms, handlers)}
      {...rest}
    />
  )
}

/** Stars and folders are changed outside the editor, so the stored ones win over a draft's. */
function withStored(draft: Draft, stored: StudySet): Draft {
  const starred = new Map(stored.terms.map((term) => [term.id, term.starred]))
  const update = (term: Term) => ({ ...term, starred: starred.get(term.id) ?? term.starred })
  return {
    ...draft,
    set: { ...draft.set, folderId: stored.folderId, terms: draft.set.terms.map(update) },
    removed: draft.removed.map((entry) => ({ ...entry, term: update(entry.term) })),
  }
}

const fresh = (set: StudySet): Draft => ({
  set,
  chosen: { term: false, definition: false },
  removed: [],
})

/** A new set follows what is typed or pasted, until its languages are chosen by hand. */
function withGuessedLanguages({ set, chosen, removed }: Draft): Draft {
  const guess = (side: Side) => !chosen[side] && guessLanguage(set.terms.map((term) => term[side]))
  return {
    set: {
      ...set,
      termLang: guess('term') || set.termLang,
      defLang: guess('definition') || set.defLang,
    },
    chosen,
    removed,
  }
}

const LANGUAGE_KEY = { term: 'termLang', definition: 'defLang' } as const

/** Keyed by set, so going from one editor to another never carries contents over. */
export default function EditSet() {
  const { id } = useParams()
  return <Editor key={id ?? 'new'} id={id} />
}

const OVER_EDITOR = { overEditor: true }

/**
 * The import dialog as a history entry of its own, on top of the editor. The
 * phone's back button then closes the dialog instead of leaving the page.
 */
function useImportDialog() {
  const navigate = useNavigate()
  const { pathname, search, state } = useLocation()
  // While this page fades out the address is already the next page's.
  const [own] = useState(pathname)
  const open = pathname === own && new URLSearchParams(search).get('import') === '1'
  const onTop = (state as Partial<typeof OVER_EDITOR> | null)?.overEditor === true

  const show = useCallback(
    () => navigate(`${own}?import=1`, { state: OVER_EDITOR }),
    [navigate, own],
  )

  // Links open the dialog straight away; put the editor underneath it.
  const arrived = useRef(false)
  useEffect(() => {
    if (arrived.current) return
    arrived.current = true
    if (!open || onTop) return
    navigate(own, { replace: true })
    show()
  }, [navigate, onTop, open, own, show])

  // Going back takes a moment, and a second one would leave the editor.
  const closing = useRef(false)
  useEffect(() => {
    if (!open) closing.current = false
  }, [open])
  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true
    if (onTop) navigate(-1)
    else navigate(own, { replace: true })
  }, [navigate, onTop, own])

  return { open, show, close }
}

function Editor({ id }: { id: string | undefined }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  // As it was on arrival. The import dialog changes the state, which must not load the set again.
  const [fillIn] = useState(() => (state as { fillIn?: boolean } | null)?.fillIn === true)
  const [draft, setDraft] = useState<Draft | null>(() =>
    id ? null : (readDraft(id) ?? fresh(blankSet())),
  )
  const [restored, setRestored] = useState(() => !id && readDraft(id) !== null)
  const importDialog = useImportDialog()
  const [importPending, setImportPending] = useState(false)
  const [error, setError] = useState('')
  const [addedId, setAddedId] = useState('')
  /** Cards that came in without one of their sides, marked until they have both. */
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(new Set())
  const errorRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  /** As it was loaded. Anything else is unsaved work. */
  const loaded = useRef(draft)
  useEffect(() => {
    if (draft && draft !== loaded.current) writeDraft(id, draft)
  }, [id, draft])

  /** What to focus once the change that puts it on the page is there. */
  const focusNext = useRef<{ id: string; block: ScrollLogicalPosition } | null>(null)
  useEffect(() => {
    const target = focusNext.current && document.getElementById(focusNext.current.id)
    if (!target) return
    target.focus({ preventScroll: true })
    // jsdom has no layout to scroll.
    ;(target.closest('li') ?? target).scrollIntoView?.({ block: focusNext.current!.block })
    focusNext.current = null
  }, [draft])

  useEffect(() => {
    if (!id) return
    void getSet(id).then((found) => {
      const saved = readDraft(id)
      const next = saved && found ? withStored(saved, found) : fresh(found ?? blankSet())
      loaded.current = next
      setRestored(saved !== null)
      setFlagged(new Set(next.set.terms.filter((term) => !isComplete(term)).map((term) => term.id)))
      const missing = fillIn ? missingField(next.set.terms) : null
      if (missing) focusNext.current = { id: missing, block: 'center' }
      setDraft(next)
    })
  }, [id, fillIn])

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'center' })
  }, [error])

  const [readingsAsked, setReadingsAsked] = useState(false)
  const withReading = useMemo(
    () =>
      readingsAsked ||
      Boolean(
        draft &&
          (draft.set[LANGUAGE_KEY[readingSide(draft.set)]].startsWith('ja') ||
            draft.set.terms.some((term) => term.reading)),
      ),
    [draft, readingsAsked],
  )

  const filledCount = useMemo(() => draft?.set.terms.filter(isComplete).length ?? 0, [draft])

  // A saved set keeps the languages it has; this only offers.
  const suggestions = useMemo(() => {
    if (!id || !draft) return []
    return (['term', 'definition'] as const).flatMap((side) => {
      const texts = draft.set.terms.map((term) => term[side])
      const code = draft.chosen[side] ? null : suggestLanguage(texts, draft.set[LANGUAGE_KEY[side]])
      return code ? [{ side, code }] : []
    })
  }, [id, draft])

  if (!draft) return <Page />
  const { set, removed } = draft

  // From the latest draft, never the one on screen: a card that is fading out
  // still answers clicks, with handlers that remember the set as it was.
  const edit = (change: (current: Draft) => Partial<Draft> | null) => {
    setError('')
    setDraft((current) => {
      const changes = current && change(current)
      if (!changes) return current
      const next = { ...current, ...changes }
      return !id && next.set.terms !== current.set.terms ? withGuessedLanguages(next) : next
    })
  }

  const patch = (changes: Partial<StudySet>) =>
    edit((current) => ({ set: { ...current.set, ...changes } }))

  const patchTerms = (change: (terms: Term[]) => Term[]) =>
    edit((current) => ({ set: { ...current.set, terms: change(current.set.terms) } }))

  const patchTerm = (termId: string, changes: Partial<Term>) =>
    patchTerms((terms) =>
      terms.map((term) => (term.id === termId ? { ...term, ...changes } : term)),
    )

  const reorder = (termIds: string[]) =>
    patchTerms((terms) => {
      const place = new Map(termIds.map((termId, i) => [termId, i]))
      return [...terms].sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))
    })

  const chooseLanguage = (side: Side, code: string) =>
    edit((current) => ({
      set: { ...current.set, [LANGUAGE_KEY[side]]: code },
      chosen: { ...current.chosen, [side]: true },
    }))

  const addTerm = () => {
    const term = blankTerm()
    setAddedId(term.id)
    patchTerms((terms) => [...terms, term])
  }

  const removeTerm = (termId: string) => {
    const index = set.terms.findIndex((term) => term.id === termId)
    // A card that is fading out still answers clicks.
    if (index < 0) return
    const neighbour = set.terms[index + 1] ?? set.terms[index - 1]
    if (neighbour) focusNext.current = { id: removeId(neighbour.id), block: 'nearest' }
    edit((current) => {
      const terms = current.set.terms
      const index = terms.findIndex((term) => term.id === termId)
      if (index < 0 || terms.length <= 1) return null
      const term = terms[index]
      return {
        set: { ...current.set, terms: terms.filter((other) => other !== term) },
        // An empty row is nothing to bring back.
        ...(!isBlank(term) && {
          removed: [...current.removed, { term, index, after: terms[index - 1]?.id }],
        }),
      }
    })
  }

  const restoreTerm = () => {
    const last = removed.at(-1)
    if (last) focusNext.current = { id: removeId(last.term.id), block: 'nearest' }
    edit((current) => {
      const entry = current.removed.at(-1)
      if (!entry) return null
      const terms = [...current.set.terms]
      const before = terms.findIndex((term) => term.id === entry.after)
      terms.splice(before < 0 ? entry.index : before + 1, 0, entry.term)
      return { set: { ...current.set, terms }, removed: current.removed.slice(0, -1) }
    })
  }

  /** Enter goes to the next side still missing, or adds a card after the last one. */
  const onEnter = (termId: string, side: Side) => {
    const index = set.terms.findIndex((term) => term.id === termId)
    if (index < 0) return
    const rest = set.terms.slice(index + 1).filter((term) => flagged.has(term.id))
    const next = flagged.has(termId) ? missingField(rest) : null
    const field = next && document.getElementById(next)
    if (field) {
      field.focus({ preventScroll: true })
      field.scrollIntoView?.({ block: 'center' })
    } else if (side === 'definition' && index === set.terms.length - 1) addTerm()
  }

  const discardDraft = async () => {
    clearDraft(id)
    setRestored(false)
    const next = fresh((id && (await getSet(id))) || blankSet())
    loaded.current = next
    setDraft(next)
  }

  const submit = async () => {
    if (!set.title.trim()) {
      setError(t.editor.needTitle)
      titleRef.current?.focus()
      return
    }
    if (filledCount < 2) {
      setError(t.editor.needCards)
      return
    }
    const saved = await saveSet(set)
    clearDraft(id)
    moveImport(id, saved.id)
    navigate(`/set/${saved.id}`)
  }

  const lastRemoved = removed.at(-1)?.term
  const lastRemovedName = lastRemoved && (lastRemoved.term.trim() || lastRemoved.definition.trim())

  return (
    <Page width="max-w-[1100px]">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{id ? t.editor.editTitle : t.editor.createTitle}</h1>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={importDialog.show}>
            {importPending ? t.editor.importPending : t.editor.import}
          </Button>
          <Button size="sm" onClick={submit}>
            {t.editor.save}
          </Button>
        </div>
      </header>

      {restored && (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-indigo-soft px-4 py-2 text-sm"
        >
          {t.editor.draftRestored}
          <Button variant="ghost" size="sm" onClick={() => void discardDraft()}>
            {t.editor.discardDraft}
          </Button>
        </div>
      )}

      {error && (
        <div
          ref={errorRef}
          role="alert"
          className="mt-5 flex items-center justify-between gap-3 rounded-lg bg-coral-soft px-4 py-2 text-sm font-semibold text-coral-ink"
        >
          {error}
          <IconButton label={t.common.dismiss} size="sm" onClick={() => setError('')}>
            <IconClose width={16} height={16} />
          </IconButton>
        </div>
      )}

      <div className="mt-6 space-y-5">
        <UnderlineInput
          ref={titleRef}
          value={set.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder={t.editor.titlePlaceholder}
          caption={t.editor.title}
          aria-label={t.editor.title}
        />
        <Textarea
          rows={2}
          value={set.description}
          onChange={(e) => patch({ description: e.target.value })}
          placeholder={t.editor.descriptionPlaceholder}
          aria-label={t.editor.description}
        />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <LanguageSelect
            label={t.editor.termLanguage}
            value={set.termLang}
            onChange={(code) => chooseLanguage('term', code)}
          />
          <LanguageSelect
            label={t.editor.definitionLanguage}
            value={set.defLang}
            onChange={(code) => chooseLanguage('definition', code)}
          />
          <button
            type="button"
            onClick={() => patchTerms((terms) => [...terms].reverse())}
            className="touch-target flex items-center gap-1.5 text-[13px] font-semibold text-indigo-ink"
          >
            <IconShuffle width={14} height={14} /> {t.editor.reverse}
          </button>
          {!withReading && (
            <button
              type="button"
              onClick={() => setReadingsAsked(true)}
              className="touch-target flex items-center gap-1.5 text-[13px] font-semibold text-indigo-ink"
            >
              <IconPlus width={14} height={14} /> {t.editor.addReadings}
            </button>
          )}
        </div>
        {suggestions.map(({ side, code }) => (
          <div
            key={side}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--oq-text-soft)]"
          >
            {(side === 'term' ? t.editor.seemsTerm : t.editor.seemsDefinition)(t.languages[code])}
            <Button variant="secondary" size="sm" onClick={() => chooseLanguage(side, code)}>
              {t.editor.useLanguage(t.languages[code])}
            </Button>
          </div>
        ))}
      </div>

      <Cards
        set={set}
        flagged={flagged}
        addedId={addedId}
        withReading={withReading}
        handlers={{ change: patchTerm, remove: removeTerm, enter: onEnter, reorder }}
      />

      <motion.button
        type="button"
        onClick={addTerm}
        whileTap={{ scale: 0.99 }}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--oq-line)] py-5 text-sm font-bold text-[var(--oq-text-soft)] transition-colors hover:border-indigo-oq hover:text-indigo-ink"
      >
        <IconPlus width={18} height={18} /> {t.editor.addCard}
      </motion.button>

      {/* Stays in sight while scrolling, above the phone's navigation bar. */}
      <div role="status" className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-10 md:bottom-4">
        {lastRemovedName && (
          <div className="mx-auto mt-4 flex w-fit max-w-full items-center gap-1 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] py-1.5 pl-4 pr-2 text-sm oq-shadow-lg">
            <span className="min-w-0 truncate">
              {removed.length > 1
                ? t.editor.removedMany(removed.length, lastRemovedName)
                : t.editor.removed(lastRemovedName)}
            </span>
            <Button variant="ghost" size="sm" className="text-indigo-ink" onClick={restoreTerm}>
              {t.common.undo}
            </Button>
            <IconButton
              label={t.common.dismiss}
              size="sm"
              onClick={() => edit(() => ({ removed: [] }))}
            >
              <IconClose width={16} height={16} />
            </IconButton>
          </div>
        )}
      </div>

      <div className="mt-8 flex justify-end">
        <Button size="lg" className="max-sm:w-full" onClick={submit}>
          {t.editor.saveSet}
        </Button>
      </div>

      <ImportModal
        setId={id}
        open={importDialog.open}
        onClose={importDialog.close}
        onPending={setImportPending}
        onImport={(terms) => {
          const incomplete = terms.filter((term) => !isComplete(term)).map((term) => term.id)
          setFlagged((ids) => new Set([...ids, ...incomplete]))
          patchTerms((current) => [...current.filter((term) => !isBlank(term)), ...terms])
        }}
      />
    </Page>
  )
}
