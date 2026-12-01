import { createSpatialIndex, screenToCanvas } from '../renderer/geometry.js'

// The topmost drawn body at a point of the viewport, for tests and previews of
// painting. What a pointer picks there is engine/interaction/pick.js.
export function topAt(snapshot, point, camera = { x: 0, y: 0, z: 1 }, pageId) {
  return createSpatialIndex(Object.values(snapshot.store), pageId).hitsAtPoint(screenToCanvas(point, camera), 4 / camera.z)[0] || null
}
