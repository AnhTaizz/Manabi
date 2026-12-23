import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react'
import { Page } from '../components/layout/AppShell'
import { Button, IconButton } from '../components/ui/Button'
import { IconClose, IconPlus, IconShuffle, IconTrash } from '../components/ui/Icon'
import { Textarea, UnderlineInput } from '../components/ui/Input'
import { ImportModal } from '../components/ImportModal'
import { t } from '../i18n/vi'
import { clearDraft, readDraft, writeDraft } from '../lib/draft'
import { looksJapanese } from '../lib/parseImport'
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

function CardRow({
  term,
  index,
  set,
  autoFocus,
  onChange,
  onRemove,
  onEnterAtEnd,
}: {
  term: Term
  index: number
  set: StudySet
  autoFocus: boolean
  onChange: (changes: Partial<Term>) => void
  onRemove: () => void
  onEnterAtEnd: () => void
}) {
  // Dragging starts from the handle only. With the whole card draggable, a
  // finger on the list moved cards instead of scrolling the page.
  const drag = useDragControls()
  return (
    <Reorder.Item
      value={term}
      dragListener={false}
      dragControls={drag}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0 }}
      transition={{ duration: 0.18 }}
      className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)]"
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
          label={t.editor.removeCard(index + 1)}
          size="sm"
          onClick={onRemove}
          disabled={set.terms.length <= 1}
        >
          <IconTrash width={16} height={16} />
        </IconButton>
      </div>
      <div className="grid gap-5 px-5 py-4 sm:grid-cols-2 sm:gap-6">
        <UnderlineInput
          value={term.term}
          lang={set.termLang}
          autoFocus={autoFocus}
          onChange={(e) => onChange({ term: e.target.value })}
          caption={t.common.term}
          placeholder={t.editor.termPlaceholder}
          aria-label={t.editor.termN(index + 1)}
        />
        <UnderlineInput
          value={term.definition}
          lang={set.defLang}
          onChange={(e) => onChange({ definition: e.target.value })}
          caption={t.common.definition}
          placeholder={t.editor.definitionPlaceholder}
          aria-label={t.editor.definitionN(index + 1)}
          onKeyDown={(e) => {
            const last = index === set.terms.length - 1
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && last) onEnterAtEnd()
          }}
        />
      </div>
    </Reorder.Item>
  )
}

/** Stars are changed outside the editor, so the stored ones win over a draft's. */
function withStoredStars(draft: StudySet, stored: StudySet): StudySet {
  const starred = new Map(stored.terms.map((term) => [term.id, term.starred]))
  return {
    ...draft,
    terms: draft.terms.map((term) => ({ ...term, starred: starred.get(term.id) ?? term.starred })),
  }
}

/** Keyed by set, so going from one editor to another never carries contents over. */
export default function EditSet() {
  const { id } = useParams()
  return <Editor key={id ?? 'new'} id={id} />
}

function Editor({ id }: { id: string | undefined }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [restored, setRestored] = useState(() => !id && readDraft(id) !== null)
  const [set, setSet] = useState<StudySet | null>(() => (id ? null : (readDraft(id) ?? blankSet())))
  const [importOpen, setImportOpen] = useState(() => params.get('import') === '1')
  const [error, setError] = useState('')
  const [addedId, setAddedId] = useState('')
  const [languageChosen, setLanguageChosen] = useState(false)
  const errorRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!id) return
    void getSet(id).then((found) => {
      const draft = readDraft(id)
      setRestored(draft !== null)
      setSet(draft && found ? withStoredStars(draft, found) : (found ?? blankSet()))
    })
  }, [id])

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'center' })
  }, [error])

  const filledCount = useMemo(
    () => set?.terms.filter((term) => term.term.trim() && term.definition.trim()).length ?? 0,
    [set],
  )

  if (!set) return <Page />

  const patch = (changes: Partial<StudySet>) => {
    const next = { ...set, ...changes }
    setSet(next)
    setError('')
    writeDraft(id, next)
  }

  const patchTerm = (termId: string, changes: Partial<Term>) =>
    patch({
      terms: set.terms.map((term) => (term.id === termId ? { ...term, ...changes } : term)),
    })

  const addTerm = () => {
    const term = blankTerm()
    setAddedId(term.id)
    patch({ terms: [...set.terms, term] })
  }

  const discardDraft = async () => {
    clearDraft(id)
    setRestored(false)
    setSet((id && (await getSet(id))) || blankSet())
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
    navigate(`/set/${saved.id}`)
  }

  const closeImport = () => {
    setImportOpen(false)
    if (params.has('import')) setParams({}, { replace: true })
  }

  return (
    <Page width="max-w-[1100px]">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{id ? t.editor.editTitle : t.editor.createTitle}</h1>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            {t.editor.import}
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
            onChange={(termLang) => {
              setLanguageChosen(true)
              patch({ termLang })
            }}
          />
          <LanguageSelect
            label={t.editor.definitionLanguage}
            value={set.defLang}
            onChange={(defLang) => patch({ defLang })}
          />
          <button
            type="button"
            onClick={() => patch({ terms: [...set.terms].reverse() })}
            className="touch-target flex items-center gap-1.5 text-[13px] font-semibold text-indigo-ink"
          >
            <IconShuffle width={14} height={14} /> {t.editor.reverse}
          </button>
        </div>
      </div>

      <Reorder.Group
        axis="y"
        values={set.terms}
        onReorder={(terms) => patch({ terms })}
        className="mt-6 space-y-3"
      >
        <AnimatePresence initial={false}>
          {set.terms.map((term, index) => (
            <CardRow
              key={term.id}
              term={term}
              index={index}
              set={set}
              autoFocus={term.id === addedId}
              onChange={(changes) => patchTerm(term.id, changes)}
              onRemove={() => patch({ terms: set.terms.filter((other) => other.id !== term.id) })}
              onEnterAtEnd={addTerm}
            />
          ))}
        </AnimatePresence>
      </Reorder.Group>

      <motion.button
        type="button"
        onClick={addTerm}
        whileTap={{ scale: 0.99 }}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--oq-line)] py-5 text-sm font-bold text-[var(--oq-text-soft)] transition-colors hover:border-indigo-oq hover:text-indigo-ink"
      >
        <IconPlus width={18} height={18} /> {t.editor.addCard}
      </motion.button>

      <div className="mt-8 flex justify-end">
        <Button size="lg" className="max-sm:w-full" onClick={submit}>
          {t.editor.saveSet}
        </Button>
      </div>

      <ImportModal
        open={importOpen}
        onClose={closeImport}
        onImport={(terms) =>
          patch({
            terms: [
              ...set.terms.filter((term) => term.term.trim() || term.definition.trim()),
              ...terms,
            ],
            // Without a Japanese voice the listening modes would read it as English.
            ...(!id && !languageChosen && looksJapanese(terms) && { termLang: 'ja-JP' }),
          })
        }
      />
    </Page>
  )
}
