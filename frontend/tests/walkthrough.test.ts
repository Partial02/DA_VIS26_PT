import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { indexCatalog } from '../src/domain/catalog.ts'
import { experienceReducer, initialState } from '../src/state/reducer.ts'
import { cueScene, makeScenes, prepareScenes } from '../src/walkthrough/scenes.ts'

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
