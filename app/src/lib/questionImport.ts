import { detectDelimiter, parseDelimitedTable } from './csv'
import { db } from './db'
import { fold } from './search'
import { t } from '../i18n/vi'
import {
  adaptLegacyExamJson,
  QUESTION_SCHEMA_VERSION,
  hasPositionalOptionReference,
  isLegacyExamFile,
  isQuestionGradable,
  type Question,
  type QuestionBank,
  type QuestionOption,
  type QuestionType,
} from './questionSchema'

export type ImportFormat = 'auto' | 'json' | 'csv' | 'tsv'

export interface ImportIssue {
  severity: 'error' | 'warning'
  /** 1-based question or row number when applicable. */
  location?: number
  questionId?: string
  message: string
}

export interface ParsedBankMeta {
  id?: string
  title: string
  description: string
  subject?: string
  tags: string[]
}

export interface ParseBankReport {
  detectedFormat: 'json' | 'legacy-json' | 'csv' | 'tsv' | 'unknown'
  bankMeta: ParsedBankMeta
  questions: Array<Omit<Question, 'bankId'>>
  errors: ImportIssue[]
  warnings: ImportIssue[]
  stats: {
    total: number
    valid: number
    ungradable: number
    errorCount: number
    warningCount: number
  }
}

const m = t.bankImport

export const MAX_INPUT_BYTES = 20 * 1024 * 1024
const MAX_QUESTIONS = 5000
const VALID_TYPES: ReadonlySet<string> = new Set<QuestionType>([
  'single_choice',
  'multiple_choice',
  'true_false',
])

function detectFormat(raw: string): 'json' | 'csv' | 'tsv' {
  const trimmed = raw.replace(/^\uFEFF/, '').trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json'
  return detectDelimiter(trimmed) === '\t' ? 'tsv' : 'csv'
}

/**
 * Reads the bytes of a file as text. Excel's plain "CSV" is not UTF-8, and
 * reading it as if it were replaces every accented letter for good, so that is
 * refused (null) instead. UTF-16 is recognised by its byte order mark.
 */
export function decodeText(bytes: ArrayBuffer): string | null {
  const [a, b] = new Uint8Array(bytes.slice(0, 2))
  const encoding = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : 'utf-8'
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

function parseBool(v: string): boolean | undefined {
  const s = fold(v.trim())
  if (['true', '1', 'yes', 'co', 'x'].includes(s)) return true
  if (['false', '0', 'no', 'khong'].includes(s)) return false
  return undefined
}

/** One option column, or one option in a JSON file, before blanks are dropped. */
interface OptionSlot {
  id: string
  content: string
  /** What the key may call it: "a", "0", "opt-0"… in lower case. */
  names: string[]
}

/**
 * Finds the options a written key means. Names belong to the column, not to the
 * place among the filled-in cells: with option_b blank, "C" is still option_c.
 */
function resolveKey(
  tokens: string[],
  slots: OptionSlot[],
  byInternalId: boolean,
): { ids: string[]; invalid: string[] } {
  const ids: string[] = []
  const invalid: string[] = []
  for (const token of tokens) {
    const slot =
      slots.find((s) => s.names.includes(token.toLowerCase())) ??
      (byInternalId ? slots.find((s) => s.id === token) : undefined)
    if (!slot || !slot.content.trim()) invalid.push(token)
    else if (!ids.includes(slot.id)) ids.push(slot.id)
  }
  return { ids, invalid }
}

const letterAt = (index: number) => String.fromCharCode(97 + index)

/**
 * The key of a JSON question written as `answer`: a 0-based index, a letter, an
 * option id, or the text of the option. When two readings disagree the file is
 * ambiguous and neither is taken.
 */
function resolveJsonAnswer(
  answer: unknown,
  options: QuestionOption[],
): { ids: string[]; invalid: string[] } {
  const ids: string[] = []
  const invalid: string[] = []
  for (const one of Array.isArray(answer) ? answer : [answer]) {
    if (one === null || one === undefined || one === '') continue
    const matches = new Set<string>()
    if (typeof one === 'number') {
      const byIndex = options[one]
      if (byIndex) matches.add(byIndex.id)
    } else if (typeof one === 'string') {
      const text = one.trim()
      const byId = options.find((o) => o.id === text)
      if (byId) matches.add(byId.id)
      else {
        options.forEach((o, i) => {
          if (o.content.trim() === text || text.toLowerCase() === letterAt(i) || text === String(i)) {
            matches.add(o.id)
          }
        })
      }
    }
    if (matches.size !== 1) invalid.push(typeof one === 'object' ? JSON.stringify(one) : String(one))
    else for (const id of matches) if (!ids.includes(id)) ids.push(id)
  }
  return { ids, invalid }
}

/** Ids are text here; a file may well write them as numbers. */
function asId(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined
}

interface RawQuestionCandidate {
  id: string
  originalIndex: number
  type: string
  prompt: string
  options: QuestionOption[]
  correctOptionIds: string[]
  explanation?: string
  chapter?: string
  difficulty?: string
  tags?: string[]
  source?: string
  lockOptionOrder?: boolean
  metadata?: Record<string, unknown>
  _invalidAnswerIndex?: number
  _invalidCorrectTokens?: string[]
  /** Problems found while reading the row or object, before the shared checks. */
  _errors?: string[]
  _warnings?: string[]
}

function validateAndFinalize(
  detectedFormat: ParseBankReport['detectedFormat'],
  bankMeta: ParsedBankMeta,
  candidates: RawQuestionCandidate[],
  initialErrors: ImportIssue[] = [],
  initialWarnings: ImportIssue[] = [],
): ParseBankReport {
  const errors: ImportIssue[] = [...initialErrors]
  const warnings: ImportIssue[] = [...initialWarnings]
  const questions: Array<Omit<Question, 'bankId'>> = []

  if (candidates.length > MAX_QUESTIONS) {
    errors.push({
      severity: 'error',
      message: m.tooManyQuestions(candidates.length, MAX_QUESTIONS),
    })
  }

  const seenQuestionIds = new Map<string, number>()

  // Two questions at the same place would be interleaved, so the order of the
  // file decides instead.
  const places = candidates.map((c) => c.originalIndex)
  const placesUsable =
    places.every((n) => Number.isInteger(n) && n > 0) && new Set(places).size === places.length
  if (!placesUsable) warnings.push({ severity: 'warning', message: m.renumbered })

  candidates.forEach((cand, idx) => {
    const loc = idx + 1
    const qId = cand.id.trim() || `q${loc}`

    if (seenQuestionIds.has(qId)) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.duplicateQuestionId(qId, seenQuestionIds.get(qId)!)),
      })
    } else {
      seenQuestionIds.set(qId, loc)
    }

    for (const message of cand._errors ?? []) {
      errors.push({ severity: 'error', location: loc, questionId: qId, message: m.at(loc, message) })
    }
    for (const message of cand._warnings ?? []) {
      warnings.push({ severity: 'warning', location: loc, questionId: qId, message: m.at(loc, message) })
    }

    const prompt = cand.prompt.trim()
    if (!prompt) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.noPrompt),
      })
    }

    const type: QuestionType = VALID_TYPES.has(cand.type)
      ? (cand.type as QuestionType)
      : 'single_choice'
    if (cand.type && !VALID_TYPES.has(cand.type)) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.unknownType(cand.type)),
      })
    }

    const options = cand.options ?? []
    if (options.length < 2) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.tooFewOptions(options.length)),
      })
    }

    const seenOptIds = new Set<string>()
    for (let oi = 0; oi < options.length; oi++) {
      const opt = options[oi]
      if (!opt.id || !opt.id.trim()) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: m.at(loc, m.optionNoId(oi + 1)),
        })
      } else if (seenOptIds.has(opt.id)) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: m.at(loc, m.duplicateOptionId(opt.id)),
        })
      } else {
        seenOptIds.add(opt.id)
      }
      if (!opt.content || !opt.content.trim()) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: m.at(loc, m.optionEmpty(oi + 1)),
        })
      }
    }

    if (cand._invalidAnswerIndex !== undefined) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.answerOutOfRange(cand._invalidAnswerIndex, Math.max(0, options.length - 1))),
      })
    }

    if (cand._invalidCorrectTokens && cand._invalidCorrectTokens.length > 0) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.answerUnknown(cand._invalidCorrectTokens.join(', '))),
      })
    }

    const validCorrectIds: string[] = []
    for (const cid of cand.correctOptionIds) {
      if (!seenOptIds.has(cid)) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: m.at(loc, m.keyMissing(cid)),
        })
      } else if (!validCorrectIds.includes(cid)) {
        validCorrectIds.push(cid)
      }
    }

    if ((type === 'single_choice' || type === 'true_false') && validCorrectIds.length > 1) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.tooManyKeys(type, validCorrectIds.length)),
      })
    }

    if (
      validCorrectIds.length === 0 &&
      cand._invalidAnswerIndex === undefined &&
      !(cand._invalidCorrectTokens && cand._invalidCorrectTokens.length > 0)
    ) {
      warnings.push({
        severity: 'warning',
        location: loc,
        questionId: qId,
        message: m.at(loc, m.noKey),
      })
    }

    const positionalLock = hasPositionalOptionReference(options)
    const lockOptionOrder = cand.lockOptionOrder === true || positionalLock

    questions.push({
      id: qId,
      originalIndex: placesUsable ? cand.originalIndex : loc,
      type,
      prompt: cand.prompt,
      options,
      correctOptionIds: validCorrectIds,
      ...(cand.explanation?.trim() ? { explanation: cand.explanation } : {}),
      ...(cand.chapter?.trim() ? { chapter: cand.chapter.trim() } : {}),
      ...(cand.difficulty?.trim() ? { difficulty: cand.difficulty.trim() } : {}),
      ...(cand.tags && cand.tags.length > 0 ? { tags: cand.tags } : {}),
      ...(cand.source?.trim() ? { source: cand.source.trim() } : {}),
      ...(lockOptionOrder ? { lockOptionOrder: true } : {}),
      ...(cand.metadata ? { metadata: cand.metadata } : {}),
    })
  })

  const ungradable = questions.filter((q) => !isQuestionGradable(q)).length
  const valid = questions.length - ungradable

  return {
    detectedFormat,
    bankMeta,
    questions,
    errors,
    warnings,
    stats: {
      total: questions.length,
      valid,
      ungradable,
      errorCount: errors.length,
      warningCount: warnings.length,
    },
  }
}

export function parseQuestionBankInput(
  rawText: string,
  options?: { format?: ImportFormat; fallbackTitle?: string },
): ParseBankReport {
  const fallbackTitle = options?.fallbackTitle?.trim() || m.untitled
  const emptyReport = (
    detectedFormat: ParseBankReport['detectedFormat'],
    message: string,
  ): ParseBankReport => ({
    detectedFormat,
    bankMeta: { title: fallbackTitle, description: '', tags: [] },
    questions: [],
    errors: [{ severity: 'error', message }],
    warnings: [],
    stats: { total: 0, valid: 0, ungradable: 0, errorCount: 1, warningCount: 0 },
  })

  if (!rawText || !rawText.trim()) {
    return emptyReport('unknown', m.noData)
  }

  // A character takes up to three bytes, so most files need no exact count.
  if (rawText.length * 3 > MAX_INPUT_BYTES && new Blob([rawText]).size > MAX_INPUT_BYTES) {
    return emptyReport('unknown', m.tooLarge)
  }

  const chosen =
    !options?.format || options.format === 'auto' ? detectFormat(rawText) : options.format

  if (chosen === 'json') {
    let parsed: unknown
    try {
      parsed = JSON.parse(rawText.replace(/^\uFEFF/, ''))
    } catch (err) {
      return emptyReport(
        'json',
        m.badJson(err instanceof Error ? err.message : ''),
      )
    }

    if (typeof parsed !== 'object' || parsed === null) {
      return emptyReport('json', m.jsonNoQuestions)
    }

    const version = (parsed as Record<string, unknown>).schemaVersion
    if (version !== undefined && Number(version) !== QUESTION_SCHEMA_VERSION) {
      return emptyReport('json', m.newerSchema(String(version)))
    }

    // Legacy samples/exam.json adapter
    if (isLegacyExamFile(parsed)) {
      const adapted = adaptLegacyExamJson(parsed)
      const meta: ParsedBankMeta = {
        id: adapted.id,
        title: adapted.title?.trim() || fallbackTitle,
        description: adapted.description?.trim() || '',
        subject: adapted.subject?.trim(),
        tags: [],
      }
      return validateAndFinalize(
        'legacy-json',
        meta,
        adapted.questions.map((q) => ({ ...q })),
      )
    }

    const obj = parsed as Record<string, unknown>
    const rawQuestions = Array.isArray(parsed)
      ? parsed
      : Array.isArray(obj.questions)
        ? obj.questions
        : null

    if (!rawQuestions) {
      return emptyReport('json', m.jsonNoQuestions)
    }

    const meta: ParsedBankMeta = {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTitle,
      description: typeof obj.description === 'string' ? obj.description : '',
      subject: typeof obj.subject === 'string' && obj.subject.trim() ? obj.subject.trim() : undefined,
      tags: Array.isArray(obj.tags)
        ? obj.tags.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [],
    }

    const candidates: RawQuestionCandidate[] = rawQuestions.map((item, idx) => {
      const q = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>
      const rawOpts = Array.isArray(q.options) ? q.options : []
      const opts: QuestionOption[] = rawOpts.map((o, oi) => {
        if (typeof o === 'string') return { id: `opt-${oi}`, content: o }
        const oo = (typeof o === 'object' && o !== null ? o : {}) as Record<string, unknown>
        return {
          id: asId(oo.id) ?? `opt-${oi}`,
          content: typeof oo.content === 'string' ? oo.content : '',
          ...(typeof oo.explanation === 'string' && oo.explanation.trim()
            ? { explanation: oo.explanation }
            : {}),
        }
      })

      let correctOptionIds: string[] = []
      let invalidAnswerIndex: number | undefined
      let invalidTokens: string[] = []
      const written = Array.isArray(q.correctOptionIds)
        ? q.correctOptionIds
        : q.correctOptionIds === undefined || q.correctOptionIds === null || q.correctOptionIds === ''
          ? []
          : [q.correctOptionIds]
      if (written.length > 0) {
        for (const key of written) {
          const id = asId(key)
          if (id === undefined) invalidTokens.push(JSON.stringify(key))
          else correctOptionIds.push(id)
        }
      } else if (typeof q.answer === 'number' && !(q.answer in opts)) {
        invalidAnswerIndex = q.answer
      } else {
        const resolved = resolveJsonAnswer(q.answer, opts)
        correctOptionIds = resolved.ids
        invalidTokens = resolved.invalid
      }

      return {
        id: asId(q.id) ?? `q${idx + 1}`,
        originalIndex: typeof q.originalIndex === 'number' ? q.originalIndex : idx + 1,
        type: typeof q.type === 'string' ? q.type : 'single_choice',
        prompt: typeof q.prompt === 'string' ? q.prompt : '',
        options: opts,
        correctOptionIds,
        explanation: typeof q.explanation === 'string' ? q.explanation : undefined,
        chapter: typeof q.chapter === 'string' ? q.chapter : undefined,
        difficulty: typeof q.difficulty === 'string' ? q.difficulty : undefined,
        tags: Array.isArray(q.tags)
          ? q.tags.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          : undefined,
        source: typeof q.source === 'string' ? q.source : undefined,
        lockOptionOrder: typeof q.lockOptionOrder === 'boolean' ? q.lockOptionOrder : undefined,
        metadata:
          typeof q.metadata === 'object' && q.metadata !== null
            ? (q.metadata as Record<string, unknown>)
            : undefined,
        ...(invalidAnswerIndex !== undefined ? { _invalidAnswerIndex: invalidAnswerIndex } : {}),
        ...(invalidTokens.length > 0 ? { _invalidCorrectTokens: invalidTokens } : {}),
      }
    })

    return validateAndFinalize('json', meta, candidates)
  }

  // CSV or TSV
  const sep = chosen === 'tsv' ? '\t' : detectDelimiter(rawText) === ';' ? ';' : ','
  const { rows, lines, badQuoteLines } = parseDelimitedTable(rawText, sep)
  if (rows.length < 2) return emptyReport(chosen, m.tableTooShort)

  const errors: ImportIssue[] = badQuoteLines.map((line) => ({
    severity: 'error',
    message: m.badQuote(line),
  }))
  const warnings: ImportIssue[] = []

  // "Đáp án", "dap_an" and "DAP AN" are the same heading.
  const headers = rows[0].map((h) => fold(h).trim().replace(/[\s_-]+/g, '_'))
  const known = new Set<number>()
  const col = (...names: string[]) => {
    const index = headers.findIndex((h) => names.includes(h))
    if (index !== -1) known.add(index)
    return index
  }
  const promptCol = col('prompt', 'question', 'cau_hoi', 'noi_dung', 'de_bai')
  if (promptCol === -1) return emptyReport(chosen, m.noPromptColumn)

  const idCol = col('id')
  const typeCol = col('type', 'loai')
  const correctCol = col('correct', 'answer', 'correct_option_ids', 'dap_an', 'dap_an_dung')
  const expCol = col('explanation', 'giai_thich', 'loi_giai')
  const chapCol = col('chapter', 'chuong')
  const diffCol = col('difficulty', 'do_kho')
  const tagsCol = col('tags')
  const sourceCol = col('source', 'nguon')
  const lockCol = col('lock_order', 'lockoptionorder')

  // The heading says which option a column holds, wherever the column stands.
  const optionCols: { column: number; index: number; names: string[] }[] = []
  const numbered = headers.map((h) => /^(?:option|opt|phuong_an)_?(\d+)$/.exec(h)?.[1])
  const firstNumber = numbered.includes('0') ? 0 : 1
  headers.forEach((h, column) => {
    const letter = /^(?:option|opt|phuong_an)_([a-z])$/.exec(h)?.[1] ?? /^([a-h])$/.exec(h)?.[1]
    if (letter) {
      const index = letter.charCodeAt(0) - 97
      optionCols.push({ column, index, names: [letter, String(index)] })
    } else if (numbered[column] !== undefined) {
      const n = Number(numbered[column])
      const index = n - firstNumber
      // Here "1" is the column called 1, not the second one counted from 0.
      optionCols.push({ column, index, names: [letterAt(index), String(n), `opt-${n}`, `opt_${n}`, `option_${n}`] })
    } else return
    known.add(column)
  })
  optionCols.sort((a, b) => a.index - b.index)
  if (new Set(optionCols.map((c) => c.index)).size !== optionCols.length) {
    errors.push({ severity: 'error', message: m.duplicateOptionColumn })
  }
  const ignored = rows[0].filter((h, i) => h.trim() !== '' && !known.has(i))
  if (ignored.length > 0) warnings.push({ severity: 'warning', message: m.unknownColumns(ignored) })
  if (correctCol === -1) warnings.push({ severity: 'warning', message: m.noKeyColumn })

  const hasNumberedOptions = numbered.some((n) => n !== undefined)
  const candidates: RawQuestionCandidate[] = rows.slice(1).map((cells, idx) => {
    const get = (c: number) => (c >= 0 && c < cells.length ? cells[c] : '')
    const rowErrors: string[] = []
    // An unquoted comma in a cell pushes the rest of the row one column along.
    if (cells.slice(headers.length).some((cell) => cell.trim() !== '')) {
      rowErrors.push(m.tooManyCells(lines[idx + 1], cells.length, headers.length, sep))
    }

    const slots: OptionSlot[] = optionCols.map((c) => ({
      id: `opt-${c.index}`,
      content: get(c.column),
      names: c.names,
    }))
    const filled = slots.filter((s) => s.content.trim() !== '')
    const lastFilled = slots.findLastIndex((s) => s.content.trim() !== '')
    const hasGap = filled.length > 0 && filled.length !== lastFilled + 1
    const tokens = get(correctCol)
      .split(/[;,|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    // With numbered headings "opt-1" means that heading, never the internal id.
    const { ids, invalid } = resolveKey(tokens, slots, !hasNumberedOptions)
    const tagsRaw = get(tagsCol)
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean)

    return {
      id: get(idCol).trim() || `q${idx + 1}`,
      originalIndex: idx + 1,
      type: get(typeCol).trim() || 'single_choice',
      prompt: get(promptCol),
      options: filled.map(({ id, content }) => ({ id, content })),
      correctOptionIds: ids,
      explanation: get(expCol) || undefined,
      chapter: get(chapCol) || undefined,
      difficulty: get(diffCol) || undefined,
      tags: tagsRaw.length > 0 ? tagsRaw : undefined,
      source: get(sourceCol) || undefined,
      lockOptionOrder: parseBool(get(lockCol)),
      ...(invalid.length > 0 ? { _invalidCorrectTokens: invalid } : {}),
      ...(rowErrors.length > 0 ? { _errors: rowErrors } : {}),
      ...(hasGap ? { _warnings: [m.optionGap] } : {}),
    }
  })

  const meta: ParsedBankMeta = {
    title: fallbackTitle,
    description: '',
    tags: [],
  }

  return validateAndFinalize(chosen, meta, candidates, errors, warnings)
}

export async function findExistingBankConflict(
  meta: ParsedBankMeta,
): Promise<QuestionBank | undefined> {
  if (meta.id) {
    const byId = await db.questionBanks.get(meta.id)
    if (byId) return byId
  }
  const normalized = meta.title.trim().toLowerCase()
  if (!normalized) return undefined
  const all = await db.questionBanks.toArray()
  return all.find((b) => b.title.trim().toLowerCase() === normalized)
}
