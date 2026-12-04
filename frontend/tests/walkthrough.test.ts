import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { indexCatalog } from '../src/domain/catalog.ts'
import { experienceReducer, initialState } from '../src/state/reducer.ts'
import { cueScene, makeScenes, prepareScenes } from '../src/walkthrough/scenes.ts'
import { visitedRevealOrder } from '../src/walkthrough/visitedReveal.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL('../public/data/' + name, import.meta.url), 'utf8'))
const catalog = indexCatalog(load('music-catalog.json'), load('category-model.json'))
const scenes = makeScenes(catalog)
const prepared = prepareScenes(scenes)

test('tour targets exist in the live map, playlist and picker', () => {
  for (const scene of scenes) {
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

test('reversing and interrupting tour flights restores the same trail without affecting free exploration', () => {
  let serial = 0
  for (const i of [6, 7, 6, 7, 8]) {
    const state = cueScene(prepared[i], ++serial)
    assert.equal(experienceReducer(state, { type: 'arrive', transition: serial - 1 }), state)
    const arrived = experienceReducer(state, { type: 'arrive', transition: serial })
    const trail = ['experimental--noise', 'experimental--avant-garde'].slice(0, i === 6 ? 1 : 2)
    assert.deepEqual(arrived.history, trail)
    assert.equal(arrived.genreVisits.experimental, trail.length + 1)
    assert.equal(experienceReducer(arrived, { type: 'arrive', transition: serial }), arrived)
  }
  assert.deepEqual(cueScene(prepared[0], ++serial).visits, {})
  assert.deepEqual(initialState.history, [])
})

test('the intro opens the map before the recommendation dock and the recap returns to the overview', () => {
  assert.equal(scenes[0].cinematic, 'opening')
  assert.equal(scenes[0].dock, false)
  assert.equal(scenes[1].dock, true)
  const closing = scenes.at(-1)!
  assert.equal(closing.cinematic, 'recap')
  assert.equal(closing.view.level, 'universe')
  assert.equal(closing.dock, false)
  for (const state of [prepared[0], prepared.at(-1)!]) {
    assert.notEqual(state.arrivedTransition, state.transition)
  }
})

test('the recap gives visited subgenres separate cues and leaves unvisited tracks dim', () => {
  const regions = ['experimental', 'experimental--noise', 'experimental--avant-garde']
  const orders = visitedRevealOrder(catalog, regions)
  const sequence = new Set(orders)
  // Noise and Avant-Garde account for every track in this parent genre.
  assert.deepEqual(sequence, new Set([-1, 0, 1]))
  for (const [index, track] of catalog.tracks.entries()) {
    const subgenre = regions.findIndex(id => track.subgenreIds.includes(id))
    assert.equal(orders[index], subgenre - 1 < 0 ? -1 : subgenre - 1)
  }
  assert.ok(visitedRevealOrder(catalog, []).every(order => order === -1))
})
