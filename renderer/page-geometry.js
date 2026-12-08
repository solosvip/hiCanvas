// Objects on the page: an object's own coordinates to the page's and back through its
// parents, its box on the page (a group's is the box of what is in it), and the order of
// the objects in each parent. The public geometry entry (./geometry.js) passes these on.
import { getShapeBounds, getShapeContour, hitTestShape } from './bounds.js'
import { renderFault } from './words.js'

export function orderedChildren(records) {
  const children = new Map()
  for (const record of records) {
    if (record.typeName !== 'shape') continue
    if (!children.has(record.parentId)) children.set(record.parentId, [])
    children.get(record.parentId).push(record)
  }
  for (const list of children.values()) list.sort((a, b) => {
    const left = a.index || '', right = b.index || ''
    return left < right ? -1 : left > right ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return children
}

function toLocal(point, shape) {
  const dx = point.x - shape.x, dy = point.y - shape.y
  const c = Math.cos(shape.rotation || 0), s = Math.sin(shape.rotation || 0)
  return { x: dx * c + dy * s, y: -dx * s + dy * c }
}

export function pointInShape(shape, point, tolerance = 0, context) {
  return hitTestShape(shape, point, tolerance, context)
}

function ancestors(snapshot, shapeId) {
  const chain = [], seen = new Set()
  let record = snapshot.store[shapeId]
  while (record?.typeName === 'shape') {
    if (seen.has(record.id)) throw renderFault('shape-tree', 'The parents of the shapes go round in a loop.')
    seen.add(record.id); chain.push(record); record = snapshot.store[record.parentId]
  }
  return chain
}

export function shapeToPagePoint(snapshot, shapeId, point) {
  return ancestors(snapshot, shapeId).reduce((p, shape) => {
    const c = Math.cos(shape.rotation || 0), s = Math.sin(shape.rotation || 0)
    return { x: shape.x + p.x * c - p.y * s, y: shape.y + p.x * s + p.y * c }
  }, point)
}

export function pageToShapePoint(snapshot, shapeId, point) {
  return ancestors(snapshot, shapeId).reverse().reduce(toLocal, point)
}

export function getShapePageBounds(snapshot, shapeId, context = snapshot) {
  if (snapshot.store[shapeId]?.type === 'group') {
    const children = orderedChildren(Object.values(snapshot.store)), pending = [shapeId], seen = new Set(pending), bounds = []
    for (const parentId of pending) for (const child of children.get(parentId) || []) {
      if (seen.has(child.id)) throw renderFault('shape-tree', 'The parents of the shapes go round in a loop.')
      seen.add(child.id); pending.push(child.id)
      if (child.type !== 'group') { const box = getShapePageBounds(snapshot, child.id, context); if (box) bounds.push(box) }
    }
    if (!bounds.length) return null
    const x = Math.min(...bounds.map(box => box.x)), y = Math.min(...bounds.map(box => box.y))
    return { x, y, w: Math.max(...bounds.map(box => box.x + box.w)) - x, h: Math.max(...bounds.map(box => box.y + box.h)) - y }
  }
  const shape = snapshot.store[shapeId], bounds = shape && getShapeBounds(shape, context)
  if (!bounds) return null
  const contour = getShapeContour(shape, context)
  if (!contour) return null
  if (contour.ellipse) {
    const center = shapeToPagePoint(snapshot, shapeId, { x: bounds.w / 2, y: bounds.h / 2 })
    const angle = ancestors(snapshot, shapeId).reduce((sum, record) => sum + (record.rotation || 0), 0)
    const c = Math.cos(angle), s = Math.sin(angle)
    const rx = Math.hypot(bounds.w / 2 * c, bounds.h / 2 * s), ry = Math.hypot(bounds.w / 2 * s, bounds.h / 2 * c)
    return { x: center.x - rx, y: center.y - ry, w: rx * 2, h: ry * 2 }
  }
  const corners = (contour.measured || contour.outline).map(p => shapeToPagePoint(snapshot, shapeId, p))
  const x = Math.min(...corners.map(p => p.x)), y = Math.min(...corners.map(p => p.y))
  return { x, y, w: Math.max(...corners.map(p => p.x)) - x, h: Math.max(...corners.map(p => p.y)) - y }
}
