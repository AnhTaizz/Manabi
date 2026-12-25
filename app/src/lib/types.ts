import type { Review } from './schedule'

export type TermId = string
export type SetId = string
export type FolderId = string

export interface Term {
  id: TermId
  term: string
  definition: string
  /** How the foreign word is read: kana for Japanese, a transcription for English. */
  reading?: string
  starred: boolean
  /** Optional data-URL image stored alongside the term. */
  image?: string
}

export interface StudySet {
  id: SetId
  title: string
  description: string
  terms: Term[]
  folderId?: FolderId
  termLang: string
  defLang: string
  createdAt: number
  updatedAt: number
}

export interface Folder {
  id: FolderId
  name: string
  createdAt: number
}

export type TermStatus = 'new' | 'learning' | 'mastered'

/** Per-term learning state, shared by Learn / Write / Spell. */
export interface Progress {
  setId: SetId
  termId: TermId
  /** Leitner box, 0 (unseen) .. 5 (locked in). */
  box: number
  status: TermStatus
  seen: number
  correct: number
  incorrect: number
  lastSeen: number
  /** Flashcards-only bucket: user self-reported knowledge. */
  known?: boolean
  /** When it comes back for review. Missing on progress from before MNB-007, see `reviewOf`. */
  review?: Review
}

export type StudyMode =
  | 'flashcards'
  | 'learn'
  | 'write'
  | 'spell'
  | 'test'
  | 'match'
  | 'gravity'

export interface ModeStats {
  id: string // `${setId}:${mode}`
  setId: SetId
  mode: StudyMode
  bestMs?: number
  bestScore?: number
  plays: number
  lastPlayed: number
}

export type ThemeSetting = 'light' | 'dark' | 'system'
/** Which side of the card is shown as the prompt. */
export type PromptSide = 'term' | 'definition'

export type ReviewBy = 'written' | 'flip'
export const REVIEW_SIZES = [10, 20, 50]
export const DEFAULT_REVIEW_SIZE = 20

export interface Settings {
  id: 'singleton'
  theme: ThemeSetting
  promptSide: PromptSide
  ttsEnabled: boolean
  shuffleDefault: boolean
  starredOnlyDefault: boolean
  typoTolerance: boolean
  /** After a miss in Write, copy the correct answer once before moving on. */
  retypeOnMiss: boolean
  /** In Spell, kana alone does not count for a word written in kanji. */
  kanjiOnly?: boolean
  /** Cards in one review session, `DEFAULT_REVIEW_SIZE` if never set. */
  reviewSize?: number
  /** How a review session asks, by typing if never set. */
  reviewBy?: ReviewBy
  /** Set once the user dismisses the "install this app" banner. */
  installBannerDismissed: boolean
  /** When a full library backup was last taken, 0 if never. */
  lastBackupAt: number
  /** Days between backup reminders. 0 turns them off. */
  backupReminderDays: number
  reducedMotion: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'singleton',
  theme: 'system',
  promptSide: 'term',
  ttsEnabled: true,
  shuffleDefault: false,
  starredOnlyDefault: false,
  typoTolerance: true,
  retypeOnMiss: true,
  installBannerDismissed: false,
  lastBackupAt: 0,
  backupReminderDays: 7,
  reducedMotion: false,
}
