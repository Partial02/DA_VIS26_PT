import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

/**
 * "로직 보기": Part 2 explanations of the data and the algorithms (formerly the Part 3 slides).
 * Small tags sit on the Part 2 panels; hovering one floats a live summary, clicking it opens the
 * full window. The header switch hides every tag at once for listeners who do not need them.
 */
export type LogicTopic = 'data' | 'sessions' | 'scoring' | 'playlist' | 'colors'

/** Where a window was opened from, so a topic covering two things can lead with the right one. */
export type LogicFocus = 'audio' | undefined

interface LogicValue {
  enabled: boolean
  setEnabled: (enabled: boolean) => void
  open: { topic: LogicTopic; focus?: LogicFocus } | null
  show: (topic: LogicTopic, focus?: LogicFocus) => void
  close: () => void
}

const STORAGE_KEY = 'innerverse_logic'
const Context = createContext<LogicValue | null>(null)

function storedEnabled() {
  try { return localStorage.getItem(STORAGE_KEY) !== 'off' } catch { return true }
}

export function LogicProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(storedEnabled)
  const [open, setOpen] = useState<LogicValue['open']>(null)
  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next)
    if (!next) setOpen(null)
    try { localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off') } catch { /* private mode */ }
  }, [])
  const show = useCallback((topic: LogicTopic, focus?: LogicFocus) => setOpen({ topic, focus }), [])
  const close = useCallback(() => setOpen(null), [])
  const value = useMemo(() => ({ enabled, setEnabled, open, show, close }), [enabled, setEnabled, open, show, close])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useLogic() {
  const context = useContext(Context)
  if (!context) throw new Error('LogicProvider is required')
  return context
}
