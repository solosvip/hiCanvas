import { getIndexBetween } from '@tldraw/utils'
import { getConnectionGeometry } from '../../renderer/geometry.js'
import { connectionCoordinates, linePoints } from './connection-coordinates.js'

export function connectionMiddle(geometry, kind) {
  const points = geometry.path.points
  if (kind !== 'elbow' || points.length < 4) return geometry.path.at(.5)
  const i = Math.floor((points.length - 1) / 2)
  return { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 }
}

// An index between two others ends in chance: asked for once, or the point pressed
// would be another one the next time it is looked for.
const indexes = new WeakMap()
function newIndex(points, before, after) {
  const known = indexes.get(points) || indexes.set(points, new Map()).get(points), key = `${before.id} ${after.id}`
  if (!known.has(key)) known.set(key, getIndexBetween(before.index, after.index))
  return known.get(key)
}

function middleLength(geometry, kind) {
  const points = geometry.path.points
  if (kind !== 'elbow' || points.length < 4) return geometry.path.length
  const i = Math.floor((points.length - 1) / 2)
  return Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y)
}

// Native public getShapeHandles readbacks, 2026-11-26: arrow start/end
// vertices and virtual middle; line vertices and fractional-index midpoints.
// These are page coordinates; rendering and pointer hits share this data.
// 2026-12-01, the legacy overlay canvas read back: the middle of an arrow is there
// while its body is 48 screen px long at any zoom, straight or bent, and that of an
// elbow while the leg it sits on is (20 px long it was not, 30 px long it was); for
// a finger not on 60 px, but on 200 px. Where another point could go in a line is
// drawn under the mouse only, and always for a finger: a smaller ring.
const bendMinimum = 48, elbowMinimum = 24
export function describeConnection(context, state) {
  if (state.selectedIds.length !== 1 || state.toolId !== 'select') return null
  const shape = context.index.getRecord(state.selectedIds[0])
  if (!shape || !['line', 'arrow'].includes(shape.type) || !context.targets.isSelectable(shape.id)) return null
  const geometry = getConnectionGeometry(shape, context.targets.records), coordinates = connectionCoordinates(context.index, shape.id)
  const { z } = state.camera, touch = Boolean(state.isCoarsePointer), reach = touch ? context.handleMetrics.touchHit : 0
  let handles
  if (shape.type === 'line') {
    const points = linePoints(shape)
    handles = points.flatMap((point, i) => {
      const next = points[i + 1], result = [{ id: point.id, kind: 'vertex', ...coordinates.page(point) }]
      if (next && Math.hypot(next.x - point.x, next.y - point.y) * z >= reach * 2) { const id = newIndex(shape.props.points, point, next); result.push({ id, index: id, kind: 'create', ...coordinates.page({ x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }) }) }
      return result
    })
  } else handles = [
    ...['start', 'end'].map(id => ({ id, kind: 'vertex', ...coordinates.page(geometry.terminals[id]) })),
    ...(middleLength(geometry, shape.props.kind) * z >= Math.max(shape.props.kind === 'elbow' ? elbowMinimum : bendMinimum, reach * 4) ? [{ id: 'middle', kind: shape.props.kind === 'elbow' ? 'elbow' : 'bend', ...coordinates.page(connectionMiddle(geometry, shape.props.kind)) }] : []),
  ]
  return { kind: 'connection', id: shape.id, bounds: { x: 0, y: 0, w: 0, h: 0 }, ...(touch && { touch }), handles }
}
