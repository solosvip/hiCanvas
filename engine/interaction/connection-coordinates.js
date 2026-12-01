import { shapeToPagePoint, pageToShapePoint } from '../../renderer/geometry.js'

export const clamp = value => Math.max(0, Math.min(1, value))
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const linePoints = shape => Object.values(shape.props.points).sort((a, b) => a.index < b.index ? -1 : a.index > b.index ? 1 : 0)
// Only capture the ancestry needed for coordinate transforms and conflict
// detection. No pointer-move path enumerates the board.
export function connectionCoordinates(index, id) {
  const store = Object.create(null), expected = new Map()
  for (let record = index.getRecord(id); record?.typeName === 'shape'; record = index.getRecord(record.parentId)) {
    store[record.id] = record; expected.set(record.id, JSON.stringify(record))
  }
  return { page: point => shapeToPagePoint({ store }, id, point), local: point => pageToShapePoint({ store }, id, point),
    parentsMatch: () => [...expected].every(([key, value]) => key === id || JSON.stringify(index.getRecord(key)) === value) }
}
// Native legacy Shift drag (250,400)->(550,450), 2026-11-26:
// (293.7748711599246,78.71673948385883), preserving length at 15 degrees.
export function constrainConnectionPoint(origin, point, shift) {
  if (!shift) return point
  const length = distance(origin, point), angle = Math.round(Math.atan2(point.y - origin.y, point.x - origin.x) / (Math.PI / 12)) * Math.PI / 12
  return { x: origin.x + length * Math.cos(angle), y: origin.y + length * Math.sin(angle) }
}
// The place on a path that is closest to a point, and where along its points.
export function nearestOn(points, point) {
  let best = { distance: Infinity, point: points[0], segment: 0, t: 0 }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y
    const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1))
    const projected = { x: a.x + t * dx, y: a.y + t * dy }, gap = distance(point, projected)
    if (gap < best.distance) best = { distance: gap, point: projected, segment: i, t }
  }
  return best
}
export function projectPath(path, point) {
  const { distance: gap, point: projected, segment, t } = nearestOn(path.points, point)
  const before = segment ? path.lengths[segment - 1] + t * distance(path.points[segment - 1], path.points[segment]) : 0
  return { distance: gap, point: projected, position: path.length ? before / path.length : segment ? .5 : 0 }
}
