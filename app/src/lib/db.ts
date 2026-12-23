import Dexie, { type EntityTable } from 'dexie'
import {
  DEFAULT_SETTINGS,
  type Folder,
  type ModeStats,
  type Progress,
  type Settings,
  type StudySet,
} from './types'
import type {
  ExamAttempt,
  ExamSession,
  Question,
  QuestionBank,
  QuestionProgress,
} from './questionSchema'

/**
 * Single local database. There is no server: this file is the entire
 * persistence layer. Compound key [setId+termId] lets progress survive
 * set edits and be shared across every study mode.
 *
 * Database name `openquiz` is preserved across versions so existing
 * flashcards, progress, folders and settings remain intact on upgrade.
 */
class OpenQuizDB extends Dexie {
  sets!: EntityTable<StudySet, 'id'>
  folders!: EntityTable<Folder, 'id'>
  progress!: EntityTable<Progress, 'setId'>
  modeStats!: EntityTable<ModeStats, 'id'>
  settings!: EntityTable<Settings, 'id'>
  questionBanks!: EntityTable<QuestionBank, 'id'>
  questions!: EntityTable<Question, 'bankId'>
  examSessions!: EntityTable<ExamSession, 'id'>
  examAttempts!: EntityTable<ExamAttempt, 'id'>
  questionProgress!: EntityTable<QuestionProgress, 'bankId'>

  constructor() {
    super('openquiz')
    this.version(1).stores({
      sets: 'id, title, folderId, updatedAt, createdAt',
      folders: 'id, name, createdAt',
      progress: '[setId+termId], setId, termId, status, box',
      modeStats: 'id, setId, mode, lastPlayed',
      settings: 'id',
    })
    this.version(2).stores({
      sets: 'id, title, folderId, updatedAt, createdAt',
      folders: 'id, name, createdAt',
      progress: '[setId+termId], setId, termId, status, box',
      modeStats: 'id, setId, mode, lastPlayed',
      settings: 'id',
      questionBanks: 'id, title, folderId, subject, updatedAt, createdAt',
      questions: '[bankId+id], bankId, originalIndex, chapter, type',
      examSessions: 'id, bankId, mode, status, updatedAt',
      examAttempts: 'id, bankId, mode, completedAt',
      questionProgress: '[bankId+questionId], bankId, questionId, status, flagged, lastAnsweredAt',
    })
  }
}

export const db = new OpenQuizDB()

let tellBlocked: (() => void) | null = null
db.on('blocked', () => tellBlocked?.())

/** Calls back when another tab keeps the previous version open and the upgrade has to wait. */
export function onUpgradeBlocked(callback: () => void): void {
  tellBlocked = callback
}

export async function getSettings(): Promise<Settings> {
  const stored = await db.settings.get('singleton')
  return { ...DEFAULT_SETTINGS, ...stored, id: 'singleton' }
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch, id: 'singleton' as const }
  await db.settings.put(next)
  return next
}
