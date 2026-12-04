import { connectionView } from './connection-view.js'
import { getLabelOutline, getShapeOutline } from './shape-outline.js'

const empty = Object.freeze([])
export const connected = new Set(['line', 'arrow'])
// Every object an outline description names, and what an arrow would hold on to,
// each once.
export const outlineIds = (item, targetId = null) => new Set([...(item ? [...item.ids, ...item.labelIds] : []), ...(item?.hoveredId ? [item.hoveredId] : []), ...(targetId ? [targetId] : [])])

function chainOf(store, id) {
  const chain = [], seen = new Set()
  for (let record = store.get(id); record?.typeName === 'shape' && !seen.has(record.id); record = store.get(record.parentId)) { seen.add(record.id); chain.push(record) }
  return chain
}

// Paths are relative to the object's own position: canvas coordinates are single
// precision, and a board can be scrolled far enough for that to show.
function buildPath(lines, chain) {
  const turn = chain.reduce((sum, record) => sum + (record.rotation || 0), 0), cos = Math.cos(turn), sin = Math.sin(turn)
  const origin = chain.reduce((p, record) => {
    const c = Math.cos(record.rotation || 0), s = Math.sin(record.rotation || 0)
    return { x: record.x + p.x * c - p.y * s, y: record.y + p.x * s + p.y * c }
  }, { x: 0, y: 0 })
  const path = new Path2D(), bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  const place = p => {
    const x = p.x * cos - p.y * sin, y = p.x * sin + p.y * cos
    bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x); bounds.top = Math.min(bounds.top, y); bounds.bottom = Math.max(bounds.bottom, y)
    return { x, y }
  }
  for (const { points, closed, ellipse, d } of lines) {
    if (d) {
      // Turned as a whole; `points` follow the curves closely enough to bound them.
      for (const point of points) place(point)
      path.addPath(new Path2D(d), { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 })
      continue
    }
    if (ellipse) {
      const { x, y, rx, ry } = ellipse, center = place({ x, y })
      for (const dx of [-rx, rx]) for (const dy of [-ry, ry]) place({ x: x + dx, y: y + dy })
      path.moveTo(center.x + rx * cos, center.y + rx * sin)
      path.ellipse(center.x, center.y, rx, ry, turn, 0, Math.PI * 2)
    } else points.forEach((point, i) => { const p = place(point); if (i) path.lineTo(p.x, p.y); else path.moveTo(p.x, p.y) })
    if (closed) path.closePath()
  }
  return bounds.left <= bounds.right ? Object.freeze({ path, origin, left: origin.x + bounds.left, top: origin.y + bounds.top, right: origin.x + bounds.right, bottom: origin.y + bounds.bottom }) : null
}

// Built again only for the objects whose record, ancestors or route changed.
export function createOutlinePaths(store) {
  const cache = new Map()
  function read(id, labelOnly) {
    const chain = chainOf(store, id), shape = chain[0]
    if (!shape) return null
    const geometry = connected.has(shape.type) ? connectionView(store).get(id) : null
    const before = cache.get(id)
    if (before && before.labelOnly === labelOnly && before.geometry === geometry && before.chain.length === chain.length && chain.every((record, i) => record === before.chain[i])) return before.value
    const value = buildPath(labelOnly ? getLabelOutline(shape, geometry) : getShapeOutline(shape, geometry), chain)
    cache.set(id, { chain, geometry, labelOnly, value })
    return value
  }
  return (item, targetId = null) => {
    if (!item && !targetId) { cache.clear(); return empty }
    const labels = new Set(item?.labelIds), ids = outlineIds(item, targetId)
    for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id)
    return [...ids].map(id => read(id, labels.has(id))).filter(Boolean)
  }
}
