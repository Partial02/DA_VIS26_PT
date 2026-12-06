import type { Catalog } from '../domain/catalog.ts'
import { scoredPlaylist } from '../domain/catalog.ts'
import { experienceReducer, initialState } from '../state/reducer.ts'
import type { Destination, ExperienceState } from '../state/reducer.ts'

export const tourLayers = { attention: true, narration: true }

export const tourHref = (page: number) => page === 1 ? '#/explore/tour' : `#/explore/tour/${page}`

export interface TourAnnotation {
  label: string
  target: { selector: string } | { spaceId: string; fallback?: string }
  controlSelector?: string
}

export interface TourScene {
  title: string
  text: string
  view: Destination
  dock: boolean
  dockEntrance?: boolean
  map?: boolean
  panel?: 'genres' | 'visits'
  table?: boolean
  picker?: boolean
  highlight?: string
  cameraFocus?: string
  cinematic?: 'opening' | 'overview' | 'recap'
  figure?: 'dataset' | 'colors' | 'sessions' | 'selection' | 'score' | 'playlist'
  cameraSeconds?: number
  subtitleMs?: number
  subtitle?: boolean
  annotation?: TourAnnotation
  pickedGenre?: string
  cell?: number
  track?: string
  playTrack?: boolean
  scrollTo?: { anchor: string; align?: 'nearest' }
}

export function makeScenes(catalog: Catalog, markdown: string): TourScene[] {
  const home = { level: 'universe' } as const
  const genreId = 'experimental'
  const system = (name: string): Destination => ({ level: 'system', genreId, subgenreId: genreId + '--' + name })
  const noise = 'experimental--noise'
  const avantGarde = 'experimental--avant-garde'
  const model = catalog.categories!.model
  const cell = model.categories.findIndex(item => item.key === 'experimental_synth')
  const drums = model.categories.findIndex(item => item.key === 'experimental_drums')
  const [{ track }] = scoredPlaylist(catalog, noise, [cell])
  const overview = { view: home, dock: false, cinematic: 'overview', cameraSeconds: .85, subtitleMs: 900, subtitle: true } as const
  const stages: (Omit<TourScene, 'title' | 'text' | 'annotation'> & { annotation?: Omit<TourAnnotation, 'label'> })[] = [
    { view: home, dock: false, cinematic: 'opening', cameraSeconds: 1.55, subtitle: true },
    { ...overview, figure: 'dataset' },
    { ...overview, figure: 'colors' },
    { view: home, dock: false, panel: 'genres', cameraSeconds: .45,
      annotation: { target: { selector: '#exploreTools h2' }, controlSelector: '[data-tour-control="genres"]' } },
    { view: home, dock: true, dockEntrance: true, cameraSeconds: .45,
      annotation: { target: { selector: '#recommendationDock h2' }, controlSelector: '[aria-controls="recommendationDock"]' } },
    { view: home, dock: true, figure: 'sessions', subtitle: true, pickedGenre: genreId, scrollTo: { anchor: 'orbs', align: 'nearest' },
      annotation: { target: { selector: '[data-tour-anchor="orbs"]' } } },
    { view: home, dock: true, pickedGenre: genreId, cell, table: true, figure: 'selection', subtitle: true, scrollTo: { anchor: 'table' },
      annotation: { target: { selector: '[data-tour-anchor="table-switch"]' } } },
    { view: home, dock: true, figure: 'score', subtitle: true, pickedGenre: genreId, cell, scrollTo: { anchor: 'top-subgenre-pick', align: 'nearest' },
      annotation: { target: { selector: '[data-tour-anchor="top-subgenre-pick"]' } } },
    { view: home, dock: true, pickedGenre: genreId, cell, highlight: genreId, cameraFocus: genreId, subtitle: true,
      scrollTo: { anchor: 'top-subgenre-pick', align: 'nearest' }, annotation: { target: { spaceId: genreId } } },
    { view: system('noise'), dock: true, cell, track: track.id, playTrack: true, cameraFocus: track.id, cameraSeconds: .35,
      annotation: { target: { selector: `[data-track-id="${track.id}"]` } } },
    { view: system('noise'), figure: 'playlist', subtitle: true, dock: true, cell, track: track.id, cameraFocus: track.id, cameraSeconds: .35,
      annotation: { target: { selector: '[data-tour-anchor="track-list"]' } } },
    { view: system('noise'), dock: true, cell, track: track.id, cameraFocus: track.id, cameraSeconds: .35, scrollTo: { anchor: 'recommendations' },
      annotation: { target: { selector: '[data-pick-entry]' } } },
    { view: system('noise'), dock: true, pickedGenre: genreId, cell: drums, picker: true, track: track.id,
      cameraFocus: track.id, cameraSeconds: .35, scrollTo: { anchor: 'top-subgenre-pick', align: 'nearest' },
      annotation: { target: { selector: `[data-subgenre-pick="${avantGarde}"]` } } },
    { view: system('avant-garde'), dock: true, map: true, cell: drums,
      annotation: { target: { selector: '[data-tour-anchor="map-trail"]' } } },
    { view: home, dock: false, panel: 'visits',
      annotation: { target: { selector: '[data-genre-id="experimental"]' }, controlSelector: '[data-tour-control="visits"]' } },
    { view: home, dock: false, panel: 'visits', cinematic: 'recap', cameraSeconds: .85, subtitle: true },
  ]
  const instrumentCount = new Set(model.categories.flatMap(item => item.instruments)).size
  const copy = new Map<number, { title: string; text: string; label?: string }>()
  for (const section of markdown.split(/^## /m).slice(1)) {
    const [heading, ...body] = section.trim().split(/\r?\n/)
    const match = heading.match(/^(\d+)\s+(.+)$/)
    if (!match) continue
    const [first, ...rest] = body.filter(line => line.trim())
    const label = first?.startsWith('> ') ? first.slice(2).trim() : undefined
    const text = (label ? rest : [first, ...rest]).join('\n').trim()
      .replaceAll('{{trackCount}}', catalog.tracks.length.toLocaleString('ko-KR'))
      .replaceAll('{{genreCount}}', String(catalog.genres.length))
      .replaceAll('{{subgenreCount}}', String(catalog.subgenres.length))
      .replaceAll('{{instrumentCount}}', String(instrumentCount))
      .replaceAll('{{categoryCount}}', String(model.categories.length))
      .replaceAll('{{sessionCount}}', String(model.sessions.length))
    copy.set(Number(match[1]), { title: match[2].trim(), text, label })
  }
  return stages.map(({ annotation, ...stage }, index) => {
    const content = copy.get(index + 1)
    if (!content) throw new Error(`Missing walkthrough script heading for scene ${index + 1}`)
    const { title, text, label } = content
    return { ...stage, title, text, annotation: annotation ? { ...annotation, label: label ?? title } : undefined }
  })
}

/** Rehearse the route with the same arrival rules as manual navigation. Keep each pre-arrival state. */
export function prepareScenes(scenes: TourScene[]): ExperienceState[] {
  let previous = initialState
  return scenes.map(scene => {
    const entered = experienceReducer(previous, { type: 'navigate', destination: scene.view })
    const waitsForCamera = scene.cinematic === 'opening' || scene.cinematic === 'recap'
    const arrivedTransition = waitsForCamera ? entered.transition - 1 : entered.arrivedTransition
    const state = { ...entered, arrivedTransition, selectedTrackId: scene.track ?? null, selection: scene.cell === undefined ? [] : [scene.cell],
      pickedGenres: scene.pickedGenre ? [scene.pickedGenre] : [] }
    previous = experienceReducer(state, { type: 'arrive', transition: state.transition })
    return state
  })
}

// Give each presentation cue a new flight number, including when the presenter goes backwards.
export function cueScene(prepared: ExperienceState, serial: number): ExperienceState {
  const arrived = prepared.transition === prepared.arrivedTransition
  return { ...prepared, transition: serial, arrivedTransition: arrived ? serial : serial - 1 }
}
