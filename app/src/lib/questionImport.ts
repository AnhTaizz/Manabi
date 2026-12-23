import { parseDelimitedTable } from './csv'
import { db } from './db'
import {
  adaptLegacyExamJson,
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

const MAX_INPUT_BYTES = 20 * 1024 * 1024
const MAX_QUESTIONS = 5000
const VALID_TYPES: ReadonlySet<string> = new Set<QuestionType>([
  'single_choice',
  'multiple_choice',
  'true_false',
])

function detectFormat(raw: string): 'json' | 'csv' | 'tsv' {
  const trimmed = raw.replace(/^\uFEFF/, '').trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json'
  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? ''
  const tabs = (firstLine.match(/\t/g) ?? []).length
  const commas = (firstLine.match(/,/g) ?? []).length
  return tabs > commas ? 'tsv' : 'csv'
}

function parseBool(v: string | undefined): boolean | undefined {
  if (!v) return undefined
  const s = v.trim().toLowerCase()
  if (s === 'true' || s === '1' || s === 'yes') return true
  if (s === 'false' || s === '0' || s === 'no') return false
  return undefined
}

function resolveCorrectTokens(
  raw: string,
  options: QuestionOption[],
): { ids: string[]; invalidTokens: string[] } {
  const trimmed = raw.trim()
  if (!trimmed) return { ids: [], invalidTokens: [] }
  const tokens = trimmed
    .split(/[;,|]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  const ids: string[] = []
  const invalidTokens: string[] = []

  for (const tok of tokens) {
    // 1. Direct option ID match
    const byId = options.find((o) => o.id === tok)
    if (byId) {
      if (!ids.includes(byId.id)) ids.push(byId.id)
      continue
    }
    // 2. Single letter A..Z (0-based index)
    if (/^[A-Za-z]$/.test(tok)) {
      const idx = tok.toUpperCase().charCodeAt(0) - 65
      if (idx >= 0 && idx < options.length) {
        if (!ids.includes(options[idx].id)) ids.push(options[idx].id)
      } else {
        invalidTokens.push(tok)
      }
      continue
    }
    // 3. 0-based numeric index
    if (/^\d+$/.test(tok)) {
      const idx = Number(tok)
      if (idx >= 0 && idx < options.length) {
        if (!ids.includes(options[idx].id)) ids.push(options[idx].id)
      } else {
        invalidTokens.push(tok)
      }
      continue
    }
    invalidTokens.push(tok)
  }

  return { ids, invalidTokens }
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
}

function validateAndFinalize(
  detectedFormat: ParseBankReport['detectedFormat'],
  bankMeta: ParsedBankMeta,
  candidates: RawQuestionCandidate[],
  initialErrors: ImportIssue[] = [],
): ParseBankReport {
  const errors: ImportIssue[] = [...initialErrors]
  const warnings: ImportIssue[] = []
  const questions: Array<Omit<Question, 'bankId'>> = []

  if (candidates.length > MAX_QUESTIONS) {
    errors.push({
      severity: 'error',
      message: `Vượt quá giới hạn cho phép (${candidates.length} câu > ${MAX_QUESTIONS} câu). Hãy tách nhỏ tệp.`,
    })
  }

  const seenQuestionIds = new Map<string, number>()

  candidates.forEach((cand, idx) => {
    const loc = idx + 1
    const qId = cand.id.trim() || `q${loc}`

    if (seenQuestionIds.has(qId)) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: `Trùng ID câu hỏi "${qId}" (đã xuất hiện ở câu ${seenQuestionIds.get(qId)}).`,
      })
    } else {
      seenQuestionIds.set(qId, loc)
    }

    const prompt = cand.prompt.trim()
    if (!prompt) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: `Câu ${loc}: thiếu nội dung câu hỏi (prompt).`,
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
        message: `Câu ${loc}: loại câu hỏi "${cand.type}" chưa được hỗ trợ (dùng single_choice, multiple_choice hoặc true_false).`,
      })
    }

    const options = cand.options ?? []
    if (options.length < 2) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: `Câu ${loc}: cần ít nhất 2 phương án trả lời (hiện có ${options.length}).`,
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
          message: `Câu ${loc}: phương án thứ ${oi + 1} thiếu ID.`,
        })
      } else if (seenOptIds.has(opt.id)) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: `Câu ${loc}: trùng ID phương án "${opt.id}".`,
        })
      } else {
        seenOptIds.add(opt.id)
      }
      if (!opt.content || !opt.content.trim()) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: `Câu ${loc}: phương án thứ ${oi + 1} bị rỗng.`,
        })
      }
    }

    if (cand._invalidAnswerIndex !== undefined) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: `Câu ${loc}: chỉ số đáp án (${cand._invalidAnswerIndex}) nằm ngoài phạm vi phương án (0..${Math.max(0, options.length - 1)}).`,
      })
    }

    if (cand._invalidCorrectTokens && cand._invalidCorrectTokens.length > 0) {
      errors.push({
        severity: 'error',
        location: loc,
        questionId: qId,
        message: `Câu ${loc}: đáp án "${cand._invalidCorrectTokens.join(', ')}" nằm ngoài phạm vi phương án.`,
      })
    }

    const validCorrectIds: string[] = []
    for (const cid of cand.correctOptionIds) {
      if (!seenOptIds.has(cid)) {
        errors.push({
          severity: 'error',
          location: loc,
          questionId: qId,
          message: `Câu ${loc}: mã đáp án đúng "${cid}" không tồn tại trong danh sách phương án.`,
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
        message: `Câu ${loc}: loại ${type} chỉ được có 1 đáp án đúng (hiện có ${validCorrectIds.length}).`,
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
        message: `Câu ${loc} (${qId}): chưa có đáp án đúng — sẽ được lưu nhưng không đưa vào chấm điểm.`,
      })
    }

    const positionalLock = hasPositionalOptionReference(options)
    const lockOptionOrder = cand.lockOptionOrder === true || positionalLock

    questions.push({
      id: qId,
      originalIndex: cand.originalIndex > 0 ? cand.originalIndex : loc,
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
  const fallbackTitle = options?.fallbackTitle?.trim() || 'Ngân hàng đề mới'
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
    return emptyReport('unknown', 'Chưa có dữ liệu để kiểm tra.')
  }

  if (rawText.length > MAX_INPUT_BYTES) {
    return emptyReport('unknown', 'Tệp vượt quá giới hạn 20 MB.')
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
        `JSON không hợp lệ: ${err instanceof Error ? err.message : 'lỗi cú pháp'}.`,
      )
    }

    if (typeof parsed !== 'object' || parsed === null) {
      return emptyReport('json', 'JSON phải là một đối tượng chứa trường "questions".')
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
      return emptyReport('json', 'Thiếu mảng "questions" trong tệp JSON.')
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
          id: typeof oo.id === 'string' ? oo.id : `opt-${oi}`,
          content: typeof oo.content === 'string' ? oo.content : '',
          ...(typeof oo.explanation === 'string' && oo.explanation.trim()
            ? { explanation: oo.explanation }
            : {}),
        }
      })

      let correctOptionIds: string[] = []
      let invalidAnswerIndex: number | undefined
      if (Array.isArray(q.correctOptionIds)) {
        correctOptionIds = q.correctOptionIds.filter((x): x is string => typeof x === 'string')
      } else if (typeof q.answer === 'number' && Number.isInteger(q.answer)) {
        if (q.answer >= 0 && q.answer < opts.length) correctOptionIds = [opts[q.answer].id]
        else invalidAnswerIndex = q.answer
      }

      return {
        id: typeof q.id === 'string' ? q.id : `q${idx + 1}`,
        originalIndex:
          typeof q.originalIndex === 'number' && q.originalIndex > 0 ? q.originalIndex : idx + 1,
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
      }
    })

    return validateAndFinalize('json', meta, candidates)
  }

  // CSV or TSV
  const sep = chosen === 'tsv' ? '\t' : ','
  const { rows } = parseDelimitedTable(rawText, sep)
  if (rows.length < 2) {
    return emptyReport(chosen, 'Tệp bảng cần ít nhất 1 dòng tiêu đề và 1 dòng câu hỏi.')
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => headers.findIndex((h) => names.includes(h))
  const promptCol = col('prompt', 'question', 'cau_hoi', 'câu hỏi')
  if (promptCol === -1) {
    return emptyReport(chosen, 'Thiếu cột "prompt" (hoặc "question") trong dòng tiêu đề.')
  }

  const idCol = col('id')
  const typeCol = col('type', 'loai')
  const correctCol = col('correct', 'answer', 'correct_option_ids', 'dap_an')
  const expCol = col('explanation', 'giai_thich')
  const chapCol = col('chapter', 'chuong')
  const diffCol = col('difficulty', 'do_kho')
  const tagsCol = col('tags')
  const sourceCol = col('source', 'nguon')
  const lockCol = col('lock_order', 'lockoptionorder')

  const optionCols: number[] = []
  headers.forEach((h, i) => {
    if (/^option_[a-z0-9]+$/.test(h) || /^opt[_-]?\d+$/.test(h)) optionCols.push(i)
  })

  const candidates: RawQuestionCandidate[] = rows.slice(1).map((cells, idx) => {
    const get = (c: number) => (c >= 0 && c < cells.length ? cells[c] : '')
    const opts: QuestionOption[] = []
    optionCols.forEach((cIdx, oi) => {
      const val = get(cIdx)
      if (val.trim() !== '') {
        opts.push({ id: `opt-${oi}`, content: val })
      }
    })
    const { ids, invalidTokens } = resolveCorrectTokens(get(correctCol), opts)
    const tagsRaw = get(tagsCol)
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean)

    return {
      id: get(idCol).trim() || `q${idx + 1}`,
      originalIndex: idx + 1,
      type: get(typeCol).trim() || 'single_choice',
      prompt: get(promptCol),
      options: opts,
      correctOptionIds: ids,
      explanation: get(expCol) || undefined,
      chapter: get(chapCol) || undefined,
      difficulty: get(diffCol) || undefined,
      tags: tagsRaw.length > 0 ? tagsRaw : undefined,
      source: get(sourceCol) || undefined,
      lockOptionOrder: parseBool(get(lockCol)),
      ...(invalidTokens.length > 0 ? { _invalidCorrectTokens: invalidTokens } : {}),
    }
  })

  const meta: ParsedBankMeta = {
    title: fallbackTitle,
    description: '',
    tags: [],
  }

  return validateAndFinalize(chosen, meta, candidates)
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
