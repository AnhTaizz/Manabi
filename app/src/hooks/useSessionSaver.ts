import { useCallback, useEffect, useRef, useState } from 'react'
import { saveExamSession } from '../store/examSessions'
import type { ExamSession } from '../lib/questionSchema'
import { t } from '../i18n/vi'

export interface UseSessionSaverOptions {
  onExpired?: (session: ExamSession) => void
}

/**
 * Serializes exam/practice autosaves so rapid user actions (e.g. picking an option
 * and advancing immediately under slow IndexedDB writes) never race, conflict with
 * themselves, or clobber newer local state with stale responses.
 */
export function useSessionSaver(options?: UseSessionSaverOptions) {
  const [session, setSessionState] = useState<ExamSession | null>(null)
  const [conflictRemote, setConflictRemote] = useState<ExamSession | null>(null)
  const [submittedElsewhere, setSubmittedElsewhere] = useState<ExamSession | null>(null)
  const [sessionGone, setSessionGone] = useState(false)
  const [saveError, setSaveError] = useState('')

  const latestRef = useRef<ExamSession | null>(null)
  const savingRef = useRef(false)
  const dirtyRef = useRef(false)
  const forceRef = useRef(false)
  const actionAtRef = useRef<number | undefined>(undefined)
  const mountedRef = useRef(true)
  const idleResolversRef = useRef<Array<() => void>>([])
  const onExpiredRef = useRef(options?.onExpired)

  useEffect(() => {
    onExpiredRef.current = options?.onExpired
  }, [options?.onExpired])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const resetSession = useCallback((next: ExamSession | null) => {
    latestRef.current = next
    dirtyRef.current = false
    forceRef.current = false
    if (!mountedRef.current) return
    setSessionState(next)
    setConflictRemote(null)
    setSubmittedElsewhere(null)
    setSessionGone(false)
    setSaveError('')
  }, [])

  const drainRef = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    drainRef.current = async () => {
      if (savingRef.current) return
      savingRef.current = true
      try {
        while (dirtyRef.current && latestRef.current) {
          const toSave = latestRef.current
          const force = forceRef.current
          const actionAt = actionAtRef.current
          dirtyRef.current = false
          forceRef.current = false
          actionAtRef.current = undefined
          try {
            const res = await saveExamSession(toSave, { force, actionAt })
            // Leaving the screen must not stop the loop: the last action may still be waiting here.
            if (res.ok) {
              const cur = latestRef.current
              if (cur && cur.id === res.session.id) {
                const merged: ExamSession = {
                  ...cur,
                  startedAt: res.session.startedAt,
                  deadlineAt: res.session.deadlineAt,
                  revision: res.session.revision,
                  updatedAt: res.session.updatedAt,
                }
                latestRef.current = merged
                setSessionState(merged)
              }
              setConflictRemote(null)
              setSaveError('')
            } else if (res.conflict) {
              setConflictRemote(res.remote)
              dirtyRef.current = false
              return
            } else if (res.reason === 'submitted') {
              setSubmittedElsewhere(res.remote)
              setConflictRemote(null)
              dirtyRef.current = false
              return
            } else if (res.reason === 'expired') {
              // Discard the rejected post-deadline draft so it can never be merged on submit.
              latestRef.current = res.remote
              setSessionState(res.remote)
              dirtyRef.current = false
              if (mountedRef.current) onExpiredRef.current?.(res.remote)
              return
            } else {
              setSessionGone(true)
              setConflictRemote(null)
              dirtyRef.current = false
              return
            }
          } catch {
            setSaveError(t.exam.saveFailed)
            dirtyRef.current = false
            return
          }
        }
      } finally {
        savingRef.current = false
        if (dirtyRef.current && latestRef.current) {
          void drainRef.current()
        } else {
          const resolvers = idleResolversRef.current.splice(0)
          for (const resolve of resolvers) resolve()
        }
      }
    }
  }, [])

  const persist = useCallback((next: ExamSession, force = false, actionAt = Date.now()) => {
    latestRef.current = next
    setSessionState(next)
    dirtyRef.current = true
    actionAtRef.current = actionAt
    if (force) forceRef.current = true
    void drainRef.current()
  }, [])

  const retrySave = useCallback(() => {
    if (!latestRef.current) return
    setSaveError('')
    dirtyRef.current = true
    void drainRef.current()
  }, [])

  const waitForIdle = useCallback((): Promise<void> => {
    if (!savingRef.current && !dirtyRef.current) return Promise.resolve()
    return new Promise<void>((resolve) => {
      idleResolversRef.current.push(resolve)
    })
  }, [])

  return {
    session,
    latestRef,
    mountedRef,
    conflictRemote,
    setConflictRemote,
    submittedElsewhere,
    setSubmittedElsewhere,
    sessionGone,
    setSessionGone,
    saveError,
    resetSession,
    persist,
    retrySave,
    waitForIdle,
  }
}
