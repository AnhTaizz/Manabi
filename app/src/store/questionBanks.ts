import { db } from '../lib/db'
import { newId } from '../lib/id'
import { requestPersistentStorage } from '../lib/storage'
import { scheduleBackup } from '../lib/folderBackup'
import {
  QUESTION_SCHEMA_VERSION,
  type ExamAttempt,
  type Question,
  type QuestionBank,
  type QuestionBankId,
  type QuestionId,
  type QuestionProgress,
} from '../lib/questionSchema'

export async function listQuestionBanks(): Promise<QuestionBank[]> {
  const banks = await db.questionBanks.toArray()
  return banks.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function getQuestionBank(id: QuestionBankId): Promise<QuestionBank | undefined> {
  return db.questionBanks.get(id)
}

export async function listBankQuestions(bankId: QuestionBankId): Promise<Question[]> {
  const rows = await db.questions.where('bankId').equals(bankId).toArray()
  return rows.sort((a, b) => a.originalIndex - b.originalIndex)
}

export async function listBankProgress(
  bankId: QuestionBankId,
): Promise<Map<QuestionId, QuestionProgress>> {
  const rows = await db.questionProgress.where('bankId').equals(bankId).toArray()
  return new Map(rows.map((r) => [r.questionId, r]))
}

export async function listBankAttempts(bankId: QuestionBankId): Promise<ExamAttempt[]> {
  const rows = await db.examAttempts.where('bankId').equals(bankId).toArray()
  return rows.sort((a, b) => b.completedAt - a.completedAt)
}

export function getExamAttempt(attemptId: string): Promise<ExamAttempt | undefined> {
  return db.examAttempts.get(attemptId)
}

/**
 * Saves a question bank and all of its questions atomically in one transaction.
 * When overwriting an existing bank ID, old questions are replaced cleanly.
 */
export async function saveQuestionBankWithQuestions(
  meta: {
    id?: QuestionBankId
    title: string
    description?: string
    subject?: string
    folderId?: string
    tags?: string[]
  },
  questions: Array<Omit<Question, 'bankId'>>,
  options?: { overwrite?: boolean },
): Promise<QuestionBank> {
  const now = Date.now()
  const bankId = meta.id?.trim() || newId()

  const savedBank = await db.transaction('rw', db.questionBanks, db.questions, async () => {
    const existing = await db.questionBanks.get(bankId)
    const bank: QuestionBank = {
      id: bankId,
      title: meta.title.trim() || 'Ngân hàng đề chưa đặt tên',
      description: (meta.description ?? '').trim(),
      subject: meta.subject?.trim() || undefined,
      folderId: meta.folderId || existing?.folderId,
      tags: (meta.tags ?? []).map((s) => s.trim()).filter(Boolean),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      schemaVersion: QUESTION_SCHEMA_VERSION,
      revision: (existing?.revision ?? 0) + 1,
      questionCount: questions.length,
    }
    if (existing && options?.overwrite) {
      await db.questions.where('bankId').equals(bankId).delete()
    }
    await db.questionBanks.put(bank)
    const rows: Question[] = questions.map((q, idx) => ({
      ...q,
      bankId,
      originalIndex: q.originalIndex > 0 ? q.originalIndex : idx + 1,
    }))
    if (rows.length > 0) await db.questions.bulkPut(rows)
    return bank
  })

  void requestPersistentStorage()
  scheduleBackup()
  return savedBank
}

export async function updateQuestionBankMeta(
  bankId: QuestionBankId,
  patch: Partial<Pick<QuestionBank, 'title' | 'description' | 'subject' | 'folderId' | 'tags'>>,
): Promise<QuestionBank | undefined> {
  const bank = await db.questionBanks.get(bankId)
  if (!bank) return undefined
  const next: QuestionBank = {
    ...bank,
    ...patch,
    title: patch.title !== undefined ? patch.title.trim() || bank.title : bank.title,
    updatedAt: Date.now(),
    revision: bank.revision + 1,
  }
  await db.questionBanks.put(next)
  scheduleBackup()
  return next
}

export async function upsertQuestion(
  bankId: QuestionBankId,
  question: Omit<Question, 'bankId'>,
): Promise<Question> {
  const saved = await db.transaction('rw', db.questionBanks, db.questions, async () => {
    const bank = await db.questionBanks.get(bankId)
    if (!bank) throw new Error(`QuestionBank ${bankId} not found`)
    const row: Question = { ...question, bankId }
    await db.questions.put(row)
    const count = await db.questions.where('bankId').equals(bankId).count()
    await db.questionBanks.put({
      ...bank,
      questionCount: count,
      updatedAt: Date.now(),
      revision: bank.revision + 1,
    })
    return row
  })
  scheduleBackup()
  return saved
}

export async function deleteQuestion(
  bankId: QuestionBankId,
  questionId: QuestionId,
): Promise<Question | undefined> {
  const removed = await db.transaction(
    'rw',
    db.questionBanks,
    db.questions,
    db.questionProgress,
    async () => {
      const bank = await db.questionBanks.get(bankId)
      const existing = await db.questions.get([bankId, questionId] as never)
      if (!existing) return undefined
      await db.questions.delete([bankId, questionId] as never)
      await db.questionProgress.delete([bankId, questionId] as never)
      if (bank) {
        const count = await db.questions.where('bankId').equals(bankId).count()
        await db.questionBanks.put({
          ...bank,
          questionCount: count,
          updatedAt: Date.now(),
          revision: bank.revision + 1,
        })
      }
      return existing
    },
  )
  scheduleBackup()
  return removed
}

export async function moveBankToFolder(bankId: QuestionBankId, folderId?: string): Promise<void> {
  await updateQuestionBankMeta(bankId, { folderId })
}

export async function duplicateQuestionBank(
  bankId: QuestionBankId,
): Promise<QuestionBank | undefined> {
  const original = await db.questionBanks.get(bankId)
  if (!original) return undefined
  const questions = await listBankQuestions(bankId)
  const copyId = newId()
  return saveQuestionBankWithQuestions(
    {
      id: copyId,
      title: `${original.title} (bản sao)`,
      description: original.description,
      subject: original.subject,
      folderId: original.folderId,
      tags: [...original.tags],
    },
    questions.map(({ bankId: _b, ...rest }) => rest),
  )
}

export async function deleteQuestionBank(bankId: QuestionBankId): Promise<void> {
  await db.transaction(
    'rw',
    [db.questionBanks, db.questions, db.examSessions, db.examAttempts, db.questionProgress],
    async () => {
      await db.questionBanks.delete(bankId)
      await db.questions.where('bankId').equals(bankId).delete()
      await db.examSessions.where('bankId').equals(bankId).delete()
      await db.examAttempts.where('bankId').equals(bankId).delete()
      await db.questionProgress.where('bankId').equals(bankId).delete()
    },
  )
  scheduleBackup()
}

export async function resetBankProgress(bankId: QuestionBankId): Promise<void> {
  await db.transaction('rw', [db.questionProgress, db.examSessions, db.examAttempts], async () => {
    await db.questionProgress.where('bankId').equals(bankId).delete()
    await db.examSessions.where('bankId').equals(bankId).delete()
    await db.examAttempts.where('bankId').equals(bankId).delete()
  })
}

export async function exportQuestionBankJson(bankId: QuestionBankId): Promise<string | null> {
  const bank = await db.questionBanks.get(bankId)
  if (!bank) return null
  const questions = await listBankQuestions(bankId)
  const payload = {
    format: 'manabi-question-bank',
    schemaVersion: QUESTION_SCHEMA_VERSION,
    id: bank.id,
    title: bank.title,
    description: bank.description,
    ...(bank.subject ? { subject: bank.subject } : {}),
    ...(bank.tags.length > 0 ? { tags: bank.tags } : {}),
    exportedAt: Date.now(),
    questions: questions.map(({ bankId: _b, ...q }) => q),
  }
  return JSON.stringify(payload, null, 2)
}
