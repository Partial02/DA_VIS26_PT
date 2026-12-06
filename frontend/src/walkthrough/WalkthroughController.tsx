import { createContext, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import type { ReactNode } from 'react'
import { ExperienceContext, useExperience } from '../state/ExperienceContext'
import { experienceReducer, initialState } from '../state/reducer'
import type { Action, Destination, ExperienceState } from '../state/reducer'
import { cueScene, makeScenes, prepareScenes } from './scenes'
import type { TourScene } from './scenes'
import script from './script.md?raw'

interface Walkthrough {
  scene: TourScene
  index: number
  count: number
  visitedRegions: string[]
  entryFrom?: Destination
  go: (index: number, restart?: boolean) => void
}
const TourContext = createContext<Walkthrough | null>(null)
export const useWalkthrough = () => useContext(TourContext)

type Session = { prepared: ExperienceState[]; index: number; experience: ExperienceState; visitedRegions: string[]; entryFlight: { transition: number; from: Destination } | null }
type Cue = { type: 'cue'; index: number; restart?: boolean } | { type: 'load'; prepared: ExperienceState[] }
function startSession(prepared: ExperienceState[]): Session {
  return { prepared, index: 0, experience: prepared[0] ?? initialState, visitedRegions: [], entryFlight: null }
}
function reduceSession(session: Session, action: Cue | Action): Session {
  if (action.type === 'load') return startSession(action.prepared)
  const from = session.experience.view
  if (action.type === 'navigate' && from.level === 'system' && action.destination.level === 'system') {
    const next = session.prepared[session.index + 1]?.view
    if (next?.level === 'system' && from.subgenreId !== next.subgenreId && next.subgenreId === action.destination.subgenreId) {
      action = { type: 'cue', index: session.index + 1 }
    }
  }
  if (action.type === 'cue') {
    const experience = cueScene(session.prepared[action.index], session.experience.transition + 1)
    // The scripted visits count even when the presenter advances before the camera lands.
    const visitedRegions = action.restart ? [] : [...new Set([...session.visitedRegions, ...experience.history])]
    const entering = action.index === session.index + 1 && experience.view.level === 'system'
      && (from.level === 'universe' || (from.level === 'system' && from.genreId === experience.view.genreId && from.subgenreId !== experience.view.subgenreId))
    const entryFlight = entering ? { transition: experience.transition, from } : null
    return { ...session, index: action.index, experience, visitedRegions, entryFlight }
  }
  const experience = experienceReducer(session.experience, action)
  if (experience === session.experience) return session
  const view = experience.view
  const visited = action.type === 'arrive' && (view.level === 'system' ? view.subgenreId : view.level === 'genre' ? view.genreId : null)
  const visitedRegions = visited && !session.visitedRegions.includes(visited) ? [...session.visitedRegions, visited] : session.visitedRegions
  return { ...session, experience, visitedRegions }
}

export function WalkthroughController({ children, active }: { children: ReactNode; active: boolean }) {
  const free = useExperience()
  const { catalog } = free
  const scenes = useMemo(() => active ? makeScenes(catalog, script) : [], [active, catalog])
  const prepared = useMemo(() => prepareScenes(scenes), [scenes])
  const [session, dispatch] = useReducer(reduceSession, prepared, startSession)
  // Swap sessions before rendering the first frame of the new route.
  if (session.prepared !== prepared) dispatch({ type: 'load', prepared })
  const entryFrom = session.entryFlight?.transition === session.experience.transition ? session.entryFlight.from : undefined
  const pendingPlayback = useRef<number | null>(null)
  const { transition, arrivedTransition } = session.experience
  useEffect(() => {
    if (!active || pendingPlayback.current !== transition || arrivedTransition !== transition) return
    pendingPlayback.current = null
    const track = scenes[session.index].track!
    document.querySelector<HTMLButtonElement>(`[data-tour] #recommendationDock [data-track-id="${CSS.escape(track)}"]`)?.click()
  }, [active, transition, arrivedTransition, scenes, session.index])
  const tour = useMemo(() => active ? ({
    entryFrom,
    index: session.index, count: scenes.length, scene: scenes[session.index], visitedRegions: session.visitedRegions,
    go: (index: number, restart?: boolean) => {
      pendingPlayback.current = scenes[index].playTrack ? transition + 1 : null
      dispatch({ type: 'cue', index, restart })
    },
  }) : null, [active, session.index, session.visitedRegions, scenes, entryFrom, transition])
  return <TourContext.Provider value={tour}>
    <ExperienceContext.Provider value={active ? { catalog, state: session.experience, dispatch } : free}>{children}</ExperienceContext.Provider>
  </TourContext.Provider>
}
