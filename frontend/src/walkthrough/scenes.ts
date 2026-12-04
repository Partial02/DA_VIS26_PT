import type { Catalog } from '../domain/catalog.ts'
import { scoredPlaylist } from '../domain/catalog.ts'
import { experienceReducer, initialState } from '../state/reducer.ts'
import type { Destination, ExperienceState } from '../state/reducer.ts'

export const tourLayers = { attention: true, narration: true, navigation: true }

export interface TourAnnotation {
  label: string
  target: { selector: string } | { spaceId: string; fallback?: string }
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
  highlight?: string
  cameraFocus?: string
  cinematic?: 'opening' | 'recap'
  cameraSeconds?: number
  subtitleMs?: number
  subtitle?: boolean
  annotation?: TourAnnotation
  pickedGenre?: string
  cell?: number
  track?: string
  scrollTo?: { anchor: string; align?: 'nearest' }
}

export function makeScenes(catalog: Catalog): TourScene[] {
  const home = { level: 'universe' } as const
  const genreId = 'experimental'
  const genre = { level: 'genre', genreId } as const
  const system = (name: string): Destination => ({ level: 'system', genreId, subgenreId: genreId + '--' + name })
  const noise = 'experimental--noise'
  const cell = catalog.categories!.model.categories.findIndex(item => item.key === 'experimental_synth')
  const track = scoredPlaylist(catalog, noise, [cell])[0].track
  return [
    { title: '음악의 우주를 탐험해 볼까요', view: home, dock: false, cinematic: 'opening', cameraSeconds: 1.55, subtitle: true,
      text: `별 하나가 곡 한 곡입니다. ${catalog.tracks.length.toLocaleString('ko-KR')}곡이 펼쳐진 이 지도에서 장르를 고르고, 그 안의 소리를 찾아가 볼게요.` },
    { title: '장르 안의 악기 구슬', view: home, dock: true, dockEntrance: true, pickedGenre: genreId, scrollTo: { anchor: 'orbs', align: 'nearest' },
      text: '같은 장르에서 자주 쓰이는 악기일수록 구슬이 큽니다. 다른 장르보다 두드러지는 악기는 더 진하고, 무늬로 악기군을 구분합니다.',
      annotation: { target: { selector: '[data-tour-anchor="orbs"]' }, label: 'Experimental · 악기군' } },
    { title: '장르 × 악기', view: home, dock: true, pickedGenre: genreId, cell, table: true, scrollTo: { anchor: 'table' },
      text: '행은 장르, 열은 악기군입니다. 히트맵의 진하기와 버블의 크기는 사용 비율을 보여줍니다. 칸이나 행·열을 눌러 조합을 고를 수 있습니다.',
      annotation: { target: { selector: '[data-tour-anchor="table-switch"]' }, label: '히트맵 / 버블' } },
    { title: '별 사이의 거리 읽기', view: home, dock: false, highlight: genreId, cameraFocus: genreId, subtitle: true,
      text: 't-SNE는 장르·세부장르·악기 태그가 비슷한 곡을 가까이 배치합니다. 가는 선은 일부 곡 쌍을 잇고, 구형으로 조정한 화면 거리는 실제 음향 차이와 다를 수 있습니다.',
      annotation: { target: { spaceId: genreId }, label: '대장르 · 같은 색으로 빛나는 곡' } },
    { title: '지도에서 장르 찾기', view: home, dock: false, panel: 'genres', highlight: genreId,
      text: '왼쪽 목록에서 이름을 찾거나 지도에서 별을 가리켜 보세요. 같은 장르의 별이 함께 물들고, 이름을 누르면 그 안으로 들어갑니다.',
      annotation: { target: { selector: '[data-genre-option="experimental"]' }, label: '지도와 같은 장르' } },
    { title: 'Experimental 안의 Noise', view: genre, dock: false, highlight: noise,
      text: '연한 장르색 사이에서 Noise에 속한 별만 진하게 빛납니다. 드래그로 회전하고, 오른쪽 드래그로 이동하고, 휠로 가까이 다가갈 수 있습니다.',
      annotation: { target: { spaceId: noise, fallback: '#worldTitle' }, label: '세부장르에 속한 곡' } },
    { title: '별과 플레이리스트', view: system('noise'), dock: true, cell, track: track.id, cameraFocus: track.id,
      text: '별의 크기는 곡 점수를 나타냅니다. 별이나 오른쪽 목록에서 같은 곡을 눌러 보세요. 재생하면 별빛과 아래의 음악 막대가 소리에 반응합니다.',
      annotation: { target: { spaceId: track.id, fallback: '[data-track-id="' + track.id + '"]' }, label: '플레이리스트에서 선택된 곡' } },
    { title: '미니맵에 남은 경로', view: system('avant-garde'), dock: true, map: true, cell, scrollTo: { anchor: 'recommendations' },
      text: 'Noise에서 Avant-Garde로 옮겨 왔습니다. 미니맵의 선은 방문 경로, 고리는 현재 위치, 점선은 카메라 시야입니다. 오른쪽 아래 카드와 필터에서 다음 탐색을 고릅니다.',
      annotation: { target: { selector: '[data-tour-anchor="map-trail"]' }, label: 'Noise → Avant-Garde' } },
    { title: '방문 기록 읽기', view: home, dock: false, panel: 'visits',
      text: '탐색률은 한 번이라도 방문한 영역의 비율입니다. 큰 막대는 전체 장르 방문 중 비중, 작은 막대는 해당 장르 안에서의 방문 비중입니다. 다시 찾은 장르의 별에는 색과 밝기가 쌓입니다.',
      annotation: { target: { selector: '[data-genre-id="experimental"]' }, label: '이번 탐색에서 방문한 장르' } },
    { title: '우리가 지나온 별자리', view: home, dock: false, cinematic: 'recap', cameraSeconds: .85, subtitle: true,
      text: '방금 둘러본 영역이 방문한 순서대로 하나씩 밝아집니다.' },
  ]
}

/** Rehearse the route with the same arrival rules as manual navigation. Keep each pre-arrival state. */
export function prepareScenes(scenes: TourScene[]): ExperienceState[] {
  let previous = initialState
  return scenes.map(scene => {
    const entered = experienceReducer(previous, { type: 'navigate', destination: scene.view })
    const arrivedTransition = scene.cinematic ? entered.transition - 1 : entered.arrivedTransition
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
