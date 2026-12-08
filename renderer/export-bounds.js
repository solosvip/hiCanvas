import { getShapeBounds, getShapeContour, shapeToPagePoint, getHandDrawnContour, getConnectionGeometry } from './geometry.js'
import { strokeWidth } from './geo-metrics.js'
import { geoLabelLayout } from './geo-label.js'
import { boxPolygon, clipPolygon } from './polygon-clip.js'
import { pageRotation } from './card-shadow.js'
import { embedShadow } from './embed-content.js'
import { noteShadowReach } from './note-shadow.js'
import { renderError, renderFault } from './words.js'

export const CANVAS_EXPORT_LIMITS = Object.freeze({ edge: 8192, pixels: 16_000_000, bytes: 64_000_000, timeout: 30_000 })
const union = boxes => {
  if (!boxes.length) return null
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y }
}
const envelope = points => union(points.map(p => ({ ...p, w: 0, h: 0 })))

function inkBox(shape, context) {
  const box = getShapeBounds(shape, context)
  if (!box) return null
  let result = box
  if (shape.type === 'geo') {
    const hand = getHandDrawnContour(shape), margin = strokeWidth(shape.props) / 2
    const points = hand?.outline.flatMap(p => [{ x: p.x - p.width / 2, y: p.y - p.width / 2 }, { x: p.x + p.width / 2, y: p.y + p.width / 2 }]) || getShapeContour(shape).outline
    const ink = envelope(points)
    result = { x: ink.x - margin, y: ink.y - margin, w: ink.w + margin * 2, h: ink.h + margin * 2 }
    const label = geoLabelLayout(shape.props)
    if (label.lines.some(line => line.text.trim())) result = union([result, label])
  } else if (shape.type === 'text') {
    // Letters may touch the box, and their outline lies around them.
    const margin = shape.props.scale || 1
    result = { x: box.x - margin, y: box.y - margin, w: box.w + margin * 2, h: box.h + margin * 2 }
  } else if (['line', 'arrow'].includes(shape.type)) {
    const margin = getConnectionGeometry(shape, context).width / 2
    result = { x: box.x - margin, y: box.y - margin, w: box.w + margin * 2, h: box.h + margin * 2 }
  } else if (shape.type === 'frame') {
    // Titles are export decorations in world units, independent of camera.
    result = { x: -7, y: -28, w: box.w + 16, h: box.h + 29 }
  } else if (shape.type === 'note') {
    // The paper and as far as its shadow can be seen (./note-shadow.js).
    const scale = shape.props.scale || 1, reach = noteShadowReach(box.w / scale, box.h / scale)
    result = { x: reach.x * scale, y: reach.y * scale, w: reach.w * scale, h: reach.h * scale }
  } else if (['draw', 'highlight'].includes(shape.type)) {
    // Measured as a line without width (#378); the ink lies around it.
    const stroke = getShapeContour(shape)
    result = envelope([...stroke.outlines.flat(), ...stroke.measured])
  } else if (['bookmark', 'embed'].includes(shape.type)) {
    // With as far as its shadow can be seen, if it casts one (#512).
    result = union([box, ...embedShadow(shape)?.boxes(shape.props, pageRotation(id => context.store[id], shape)) ?? []])
  }
  return result
}

function geometryBox(shape, { snapshot, records }) {
  let polygon = getShapeContour(shape, snapshot)?.outline.map(point => shapeToPagePoint(snapshot, shape.id, point)) || []
  for (let parent = records[shape.parentId]; parent?.typeName === 'shape'; parent = records[parent.parentId]) {
    if (parent.type === 'frame') polygon = clipPolygon(polygon, boxPolygon(getShapeBounds(parent)).map(point => shapeToPagePoint(snapshot, parent.id, point)))
  }
  return polygon.length ? envelope(polygon) : null
}

// 'ink' follows strokes and decorations; 'geometry' is the page box of each shape
// (used by print), where only what frames cut off is left out.
export function exportBounds(scene, measure = 'ink') {
  if (!['ink', 'geometry'].includes(measure)) throw renderFault('output', 'Export bounds are measured by ink or by geometry only.')
  const boxes = []
  for (const shape of scene.shapes) {
    if (measure === 'geometry') {
      const box = geometryBox(shape, scene)
      if (box) boxes.push(box)
      continue
    }
    const box = inkBox(shape, scene.snapshot)
    if (!box) continue
    let polygon = boxPolygon(box).map(p => shapeToPagePoint(scene.snapshot, shape.id, p))
    let current = scene.records[shape.parentId]
    while (current?.typeName === 'shape') {
      if (current.type === 'frame') polygon = clipPolygon(polygon, boxPolygon(getShapeBounds(current)).map(p => shapeToPagePoint(scene.snapshot, current.id, p)))
      current = scene.records[current.parentId]
    }
    if (polygon.length) boxes.push(envelope(polygon))
  }
  return union(boxes)
}

// fit lowers the scale until the size is allowed instead of refusing.
export function exportSize(bounds, { padding = 0, scale = 2, fit = false } = {}) {
  if (!Number.isFinite(padding) || padding < 0 || !Number.isFinite(scale) || scale <= 0) {
    throw renderFault('output', 'Export padding must be non-negative and its scale positive.')
  }
  if (!bounds) return { status: 'empty' }
  if (![bounds.x, bounds.y, bounds.w, bounds.h].every(Number.isFinite) || bounds.w <= 0 || bounds.h <= 0) {
    throw renderFault('output', 'Export bounds need finite coordinates and a positive size.')
  }
  const x = Math.floor(bounds.x - padding), y = Math.floor(bounds.y - padding)
  const w = Math.ceil(bounds.x + bounds.w + padding) - x, h = Math.ceil(bounds.y + bounds.h + padding) - y
  // Rounding up both sides may pass the pixel limit by less than one percent.
  if (fit) scale = Math.min(scale, CANVAS_EXPORT_LIMITS.edge / w, CANVAS_EXPORT_LIMITS.edge / h, Math.sqrt(CANVAS_EXPORT_LIMITS.pixels * .99 / (w * h)))
  const width = Math.ceil(w * scale), height = Math.ceil(h * scale)
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width > CANVAS_EXPORT_LIMITS.edge || height > CANVAS_EXPORT_LIMITS.edge
    || width * height > CANVAS_EXPORT_LIMITS.pixels) {
    throw renderError('output.tooLarge', [], { code: 'export-size-limit', width, height, limits: CANVAS_EXPORT_LIMITS })
  }
  return Object.freeze({ status: 'ready', bounds: Object.freeze({ x, y, w, h }), width, height, scale })
}
