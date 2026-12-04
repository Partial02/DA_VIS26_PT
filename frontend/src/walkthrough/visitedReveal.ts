import type { Catalog } from '../domain/catalog.ts'

/** Give tracks in the same region one reveal cue. A specific subgenre takes precedence over its parent. */
export function visitedRevealOrder(catalog: Catalog, visitedRegions: readonly string[]) {
  const cue = new Map<string, number>()
  // Assign subgenres first so shared tracks light only once. Then fill the parent areas.
  visitedRegions.forEach((id, index) => {
    for (const track of catalog.subgenreById.get(id)?.trackIds ?? []) {
      if (!cue.has(track)) cue.set(track, index)
    }
  })
  visitedRegions.forEach((id, index) => {
    for (const track of catalog.genreById.get(id)?.trackIds ?? []) {
      if (!cue.has(track)) cue.set(track, index)
    }
  })
  const active = [...new Set(cue.values())].sort((a, b) => a - b)
  return Float32Array.from(catalog.tracks, track => active.indexOf(cue.get(track.id) ?? -1))
}
