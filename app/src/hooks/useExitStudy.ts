import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ignoreRepeatClick } from '../lib/repeatClick'

/** Put on links from the set page, so leaving a mode can step back to it. */
export const FROM_SET = { fromSet: true }

/**
 * Leaves a study mode for its set page without adding a history entry. Pushing
 * one meant the phone's back button reopened the mode that was just closed.
 */
export function useExitStudy(setId: string) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const fromSet = (state as { fromSet?: boolean } | null)?.fromSet === true
  return useCallback(() => {
    ignoreRepeatClick()
    if (fromSet) navigate(-1)
    else navigate(`/set/${setId}`, { replace: true })
  }, [fromSet, navigate, setId])
}
