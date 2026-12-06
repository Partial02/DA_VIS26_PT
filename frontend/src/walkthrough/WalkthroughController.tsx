import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import type { ReactNode } from 'react'
import { ExperienceContext, useExperience } from '../state/ExperienceContext'
import { experienceReducer, initialState } from '../state/reducer'
import type { Action, Destination, ExperienceState } from '../state/reducer'
import { cueScene, prepareScenes, tourHref } from './scenes'
import type { TourScene } from './scenes'

interface Walkthrough {
  scene: TourScene
  index: number
  count: number
  visitedRegions: string[]
  entryFrom?: Destination
  go: (index: number) => void
}
const TourContext = createContext<Walkthrough | null>(null)
export const useWalkthrough = () => useContext(TourContext)

type Session = { prepared: ExperienceState[]; index: number; experience: ExperienceState; visitedRegions: string[]; entryFlight: { transition: number; from: Destination } | null }
type Cue = { type: 'cue'; index: number } | { type: 'load'; prepared: ExperienceState[]; index: number }
function startSession({ prepared, index }: { prepared: ExperienceState[]; index: number }): Session {
  const experience = prepared[index] ?? initialState
  return { prepared, index, experience, visitedRegions: [...new Set(experience.history)], entryFlight: null }
}
function reduceSession(session: Session, action: Cue | Action): Session {
  if (action.type === 'load') return startSession(action)
  const from = session.experience.view
  if (action.type === 'cue') {
    const experience = cueScene(session.prepared[action.index], session.experience.transition + 1)
    // The scripted visits count even when the presenter advances before the camera lands.
    const visitedRegions = [...new Set([...session.visitedRegions, ...experience.history])]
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

function go(index: number) {
  location.hash = tourHref(index + 1)
}

export function WalkthroughController({ children, scenes, page }: { children: ReactNode; scenes: TourScene[]; page: number }) {
  const active = page > 0
  const free = useExperience()
  const { catalog } = free
  const prepared = useMemo(() => active ? prepareScenes(scenes) : [], [active, scenes])
  const index = active ? page - 1 : 0
  const [session, dispatch] = useReducer(reduceSession, { prepared, index }, startSession)
  if (session.prepared !== prepared) dispatch({ type: 'load', prepared, index })
  else if (session.index !== index) dispatch({ type: 'cue', index })
  const entryFrom = session.entryFlight?.transition === session.experience.transition ? session.entryFlight.from : undefined
  const playedScene = useRef<TourScene | null>(null)
  const { transition, arrivedTransition } = session.experience

  const from = session.experience.view
  const next = scenes[session.index + 1]?.view
  const tourDispatch = useCallback((action: Action) => {
    if (action.type === 'navigate' && action.destination.level === 'system' && from.level === 'system'
      && next?.level === 'system' && from.subgenreId !== next.subgenreId && next.subgenreId === action.destination.subgenreId) {
      go(session.index + 1)
    } else dispatch(action)
  }, [from, next, session.index])

  useEffect(() => {
    const scene = scenes[session.index]
    if (!active || !scene.playTrack) { playedScene.current = null; return }
    if (arrivedTransition !== transition || playedScene.current === scene) return
    playedScene.current = scene
    const track = scene.track!
    document.querySelector<HTMLButtonElement>(`[data-tour] #recommendationDock [data-track-id="${CSS.escape(track)}"]`)?.click()
  }, [active, transition, arrivedTransition, scenes, session.index])
  const tour = useMemo(() => active ? ({
    entryFrom,
    index: session.index, count: scenes.length, scene: scenes[session.index], visitedRegions: session.visitedRegions,
    go,
  }) : null, [active, session.index, session.visitedRegions, scenes, entryFrom])
  return <TourContext.Provider value={tour}>
    <ExperienceContext.Provider value={active ? { catalog, state: session.experience, dispatch: tourDispatch } : free}>{children}</ExperienceContext.Provider>
  </TourContext.Provider>
}
