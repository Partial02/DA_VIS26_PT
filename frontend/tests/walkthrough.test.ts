import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { indexCatalog, scoredPlaylist } from '../src/domain/catalog.ts'
import { rankRecommendations, topGenreDestinations } from '../src/domain/recommendations.ts'
import { experienceReducer, initialState } from '../src/state/reducer.ts'
import { cueScene, makeScenes, prepareScenes } from '../src/walkthrough/scenes.ts'
import { visitedReveal } from '../src/walkthrough/visitedReveal.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL('../public/data/' + name, import.meta.url), 'utf8'))
const catalog = indexCatalog(load('music-catalog.json'), load('category-model.json'))
const script = readFileSync(new URL('../src/walkthrough/script.md', import.meta.url), 'utf8')
const scenes = makeScenes(catalog, script)
const prepared = prepareScenes(scenes)
const noise = 'experimental--noise'
const avantGarde = 'experimental--avant-garde'
const noiseIndex = scenes.findIndex(scene => scene.view.level === 'system' && scene.view.subgenreId === noise)
const nextIndex = scenes.findIndex(scene => scene.view.level === 'system' && scene.view.subgenreId === avantGarde)

test('the tour enters from the recommendation dock and shows the map as an alternate route', () => {
  const ranking = prepared[noiseIndex - 2]
  const alternate = scenes[noiseIndex - 1]
  assert.equal(ranking.view.level, 'universe')
  assert.equal(rankRecommendations(catalog, ranking.selection, ranking.genreVisits)[0].subgenreId, noise)
  assert.equal(alternate.view.level, 'universe')
  assert.ok(alternate.dock && alternate.subtitle)
  assert.equal(alternate.highlight, 'experimental')
  assert.deepEqual(prepared[noiseIndex - 1].selection, ranking.selection)
  assert.equal(scenes.slice(0, noiseIndex).every(scene => scene.view.level === 'universe'), true)
})

test('the top track is the live playback target before the next recommendations', () => {
  const [playback, scoring, suggestions, filter] = prepared.slice(noiseIndex, nextIndex)
  const playlist = scoredPlaylist(catalog, noise, playback.selection)
  const trackId = playlist[0].track.id
  assert.notEqual(playback.arrivedTransition, playback.transition)
  assert.ok(scenes[noiseIndex].dock && !scenes[noiseIndex].figure)
  assert.equal(playback.selectedTrackId, trackId)
  assert.equal(scoring.selectedTrackId, trackId)
  assert.equal(scenes[noiseIndex + 1].figure, 'playlist')
  assert.deepEqual(scenes.filter(scene => scene.playTrack), [scenes[noiseIndex]])
  assert.deepEqual(scenes[noiseIndex].annotation?.target, { selector: `[data-track-id="${trackId}"]` })
  assert.deepEqual(suggestions.view, playback.view)
  assert.equal(suggestions.selectedTrackId, trackId)
  const ranked = rankRecommendations(catalog, suggestions.selection, suggestions.genreVisits)
  assert.ok(topGenreDestinations(ranked.filter(pick => pick.subgenreId !== noise)).some(pick => pick.subgenreId === avantGarde))

  assert.equal(scenes[nextIndex - 1].picker, true)
  assert.deepEqual(filter.view, playback.view)
  assert.notDeepEqual(filter.selection, playback.selection)
  assert.equal(rankRecommendations(catalog, filter.selection, filter.genreVisits)[0].subgenreId, avantGarde)
  assert.deepEqual(prepared[nextIndex].selection, filter.selection)
  assert.ok(scenes[nextIndex].map)
})

test('tour targets exist in the live map, playlist and picker', () => {
  for (const scene of scenes) {
    assert.ok(scene.title && scene.text)
    if (scene.view.level !== 'universe') assert.ok(catalog.genreById.has(scene.view.genreId))
    if (scene.view.level === 'system') {
      const sub = catalog.subgenreById.get(scene.view.subgenreId)!
      assert.equal(sub.genreId, scene.view.genreId)
      if (scene.track) assert.ok(sub.trackIds.includes(scene.track))
    }
    if (scene.cell !== undefined) assert.equal(catalog.categories!.model.categories[scene.cell].genreId, 'experimental')
    if (scene.highlight) assert.ok(catalog.genreById.has(scene.highlight) || catalog.subgenreById.has(scene.highlight))
  }
})

test('map figures precede contextual explanations of the highlighted instruments, ranking and tracks', () => {
  const [opening, data, colors, genres, dock, sessions, selection, ranking] = scenes
  const playlist = scenes[noiseIndex + 1]
  assert.equal(opening.cinematic, 'opening')
  assert.deepEqual([data.figure, colors.figure], ['dataset', 'colors'])
  assert.match(data.text, /TRACK_ID.*Jamendo API/)
  assert.match(colors.text, /I want hue[\s\S]*CIELAB/)
  for (const scene of [data, colors]) {
    assert.equal(scene.view.level, 'universe')
    assert.ok(scene.subtitle && !scene.dock)
  }
  assert.match(opening.text, /t-SNE/)
  assert.doesNotMatch(data.text, /t-SNE/)
  assert.deepEqual(scenes.filter(scene => scene.dock && scene.figure).map(scene => scene.figure), ['sessions', 'selection', 'score', 'playlist'])
  assert.equal(genres.panel, 'genres')
  assert.ok(dock.dockEntrance)
  assert.match(sessions.text, /125개.*16개 세션/)
  assert.match(ranking.text, /0\.86·core.*146개/s)
  assert.match(playlist.text, /match.*typical.*length/)
  for (const scene of [sessions, selection, ranking, playlist]) assert.ok(scene.dock && scene.annotation && scene.subtitle)
})

test('the walkthrough uses edited Markdown headings, labels and text', () => {
  const edited = script.replace(/^## 01 [\s\S]*?(?=^## 02 )/m,
    '## 01 음악 지도\n\n**{{trackCount}}곡**을 표시합니다.\n별 하나는 한 곡입니다.\n\n')
    .replace(/^## 04 [\s\S]*?(?=^## 05 )/m,
      '## 04 악기 실험\n\n> 악기 라벨\n\n**구슬 크기**는 사용 비율을 나타냅니다.\n\n')
  const editedScenes = makeScenes(catalog, edited)
  const opening = editedScenes[0]
  const instruments = editedScenes[3]
  assert.equal(opening.text, '**4,961곡**을 표시합니다.\n별 하나는 한 곡입니다.')
  assert.equal(instruments.title, '악기 실험')
  assert.equal(instruments.annotation?.label, '악기 라벨')
  assert.equal(instruments.text, '**구슬 크기**는 사용 비율을 나타냅니다.')
})

test('reversing and interrupting tour flights restores the same trail without affecting free exploration', () => {
  let serial = 0
  for (const i of [noiseIndex, noiseIndex + 1, nextIndex - 1, nextIndex, nextIndex - 1, noiseIndex, nextIndex, nextIndex + 1]) {
    const state = cueScene(prepared[i], ++serial)
    assert.equal(experienceReducer(state, { type: 'arrive', transition: serial - 1 }), state)
    const arrived = experienceReducer(state, { type: 'arrive', transition: serial })
    const trail = i < nextIndex ? [noise] : [noise, avantGarde]
    assert.deepEqual(arrived.history, trail)
    assert.equal(arrived.genreVisits.experimental, trail.length)
    assert.equal(experienceReducer(arrived, { type: 'arrive', transition: serial }), arrived)
  }
  assert.deepEqual(cueScene(prepared[0], ++serial).visits, {})
  assert.deepEqual(initialState.history, [])
})

test('the tour introduces visit history at the end and carries it into the map recap', () => {
  assert.deepEqual(scenes.filter(scene => scene.map), [scenes[nextIndex]])
  assert.equal(scenes.findIndex(scene => scene.dock), 4)
  assert.ok(scenes[4].dockEntrance)
  assert.equal(scenes[3].annotation?.controlSelector, '[data-tour-control="genres"]')
  assert.equal(scenes[4].annotation?.controlSelector, '[aria-controls="recommendationDock"]')
  assert.equal(scenes.findIndex(scene => scene.panel === 'visits'), scenes.length - 2)
  assert.equal(scenes.at(-2)?.annotation?.controlSelector, '[data-tour-control="visits"]')
  const closing = scenes.at(-1)!
  assert.equal(closing.cinematic, 'recap')
  assert.equal(closing.panel, 'visits')
  assert.equal(closing.view.level, 'universe')
  assert.equal(closing.dock, false)
  for (const state of [prepared[0], prepared.at(-1)!]) {
    assert.notEqual(state.arrivedTransition, state.transition)
  }
})

test('the recap gives visited subgenres separate cues and leaves unvisited tracks dim', () => {
  const regions = ['experimental', 'experimental--noise', 'experimental--avant-garde']
  const reveal = visitedReveal(catalog, regions)
  const { orders } = reveal
  const sequence = new Set(orders)
  // Noise and Avant-Garde account for every track in this parent genre.
  assert.deepEqual(sequence, new Set([-1, 0, 1]))
  assert.deepEqual(reveal.regions.map(region => region.id), regions.slice(1))
  for (const [index, track] of catalog.tracks.entries()) {
    const subgenre = regions.findIndex(id => track.subgenreIds.includes(id))
    assert.equal(orders[index], subgenre - 1 < 0 ? -1 : subgenre - 1)
  }
  assert.ok(visitedReveal(catalog, []).orders.every(order => order === -1))
})
