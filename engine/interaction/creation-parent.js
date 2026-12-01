import { pageToShapePoint } from '../../renderer/geometry.js'

// The frame the point is in becomes the parent, else the one asked for; only
// creation policy asks for one. Capture its ancestor chain, never a full-board
// snapshot.
export function captureCreationParent({ index, pick, pageId }, point, skipId = null, otherwise = pageId) {
  const parent = point && pick.frameAt(point, id => id !== skipId)
  const parentId = parent || otherwise, records = Object.create(null), expected = new Map()
  let angle = 0
  for (let record = index.getRecord(parentId); record?.typeName === 'shape'; record = index.getRecord(record.parentId)) {
    records[record.id] = record; angle += record.rotation || 0
    expected.set(record.id, JSON.stringify(record))
  }
  return {
    matches: () => [...expected].every(([id, value]) => JSON.stringify(index.getRecord(id)) === value),
    pose(bounds) {
      const point = pageToShapePoint({ store: records }, parentId, { x: bounds.x, y: bounds.y })
      return { ...point, parentId, rotation: angle ? -angle : 0 }
    },
  }
}
