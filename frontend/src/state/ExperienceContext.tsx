import { createContext, useContext, useMemo, useReducer } from 'react'
import type { Dispatch, ReactNode } from 'react'
import type { Catalog } from '../domain/catalog'
import { experienceReducer, initialState } from './reducer'
import type { Action, ExperienceState } from './reducer'

export const ExperienceContext = createContext<{ catalog: Catalog; state: ExperienceState; dispatch: Dispatch<Action> } | null>(null)

export function ExperienceProvider({ catalog, children }: { catalog: Catalog; children: ReactNode }) {
  const [state, dispatch] = useReducer(experienceReducer, initialState)
  const value = useMemo(() => ({ catalog, state, dispatch }), [catalog, state])
  return <ExperienceContext.Provider value={value}>{children}</ExperienceContext.Provider>
}

export function useExperience() {
  const context = useContext(ExperienceContext)
  if (!context) throw new Error('ExperienceProvider is required')
  return context
}
