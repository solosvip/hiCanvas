import { getShapeBounds, getShapeContour, shapeToPagePoint } from './geometry.js'
import { envelope, inkBox, union } from './ink-box.js'
import { boxPolygon, clipPolygon } from './polygon-clip.js'
import { renderError, renderFault } from './words.js'

export const CANVAS_EXPORT_LIMITS = Object.freeze({ edge: 8192, pixels: 16_000_000, bytes: 64_000_000, timeout: 30_000 })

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
    const box = inkBox(shape, scene.snapshot, id => scene.snapshot.store[id])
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
