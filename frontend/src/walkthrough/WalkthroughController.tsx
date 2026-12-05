import { createContext, useContext, useMemo, useReducer } from 'react'
import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ExperienceContext, useExperience } from '../state/ExperienceContext'
import { experienceReducer, initialState } from '../state/reducer'
import type { Action, ExperienceState } from '../state/reducer'
import { cueScene, makeScenes, prepareScenes } from './scenes'
import type { TourScene } from './scenes'
import script from './script.md?raw'

interface Walkthrough {
  scene: TourScene
  index: number
  count: number
  visitedRegions: string[]
  go: (index: number, restart?: boolean) => void
}
const TourContext = createContext<Walkthrough | null>(null)
export const useWalkthrough = () => useContext(TourContext)

type Session = { prepared: ExperienceState[]; index: number; experience: ExperienceState; visitedRegions: string[] }
type Cue = { type: 'cue'; index: number; restart?: boolean } | { type: 'load'; prepared: ExperienceState[] }
function startSession(prepared: ExperienceState[]): Session {
  return { prepared, index: 0, experience: prepared[0] ?? initialState, visitedRegions: [] }
}
function reduceSession(session: Session, action: Cue | Action): Session {
  if (action.type === 'load') return startSession(action.prepared)
  if (action.type === 'cue') {
    const experience = cueScene(session.prepared[action.index], session.experience.transition + 1)
    // The scripted visits count even when the presenter advances before the camera lands.
    const visitedRegions = action.restart ? [] : [...new Set([...session.visitedRegions, ...experience.history])]
    return { ...session, index: action.index, experience, visitedRegions }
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
  const tour = useMemo(() => active ? ({
    index: session.index, count: scenes.length, scene: scenes[session.index], visitedRegions: session.visitedRegions,
    go: (index: number, restart?: boolean) => {
      const cue = () => dispatch({ type: 'cue', index, restart })
      const { playTrack, track } = scenes[index]
      if (!playTrack || !track) { cue(); return }
      // Mount the new playlist before clicking its row within the navigation gesture.
      flushSync(cue)
      document.querySelector<HTMLButtonElement>(`[data-tour] #recommendationDock [data-track-id="${CSS.escape(track)}"]`)?.click()
    },
  }) : null, [active, session.index, session.visitedRegions, scenes])
  return <TourContext.Provider value={tour}>
    <ExperienceContext.Provider value={active ? { catalog, state: session.experience, dispatch } : free}>{children}</ExperienceContext.Provider>
  </TourContext.Provider>
}
