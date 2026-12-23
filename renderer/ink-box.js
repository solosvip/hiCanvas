import { getShapeBounds, getShapeContour, getHandDrawnContour, getConnectionGeometry } from './geometry.js'
import { strokeWidth } from './geo-metrics.js'
import { geoLabelLayout } from './geo-label.js'
import { pageRotation } from './card-shadow.js'
import { embedShadow } from './embed-content.js'
import { noteShadowReach } from './note-shadow.js'

export const union = boxes => {
  if (!boxes.length) return null
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y }
}
export const envelope = points => union(points.map(p => ({ ...p, w: 0, h: 0 })))

// How far a shape is painted, in its own coordinates: its strokes, words and shadow with it. null for one that paints
// nothing itself. `context` is what a connection finds its ends by, `read` gives a record by its id.
export function inkBox(shape, context, read) {
  const box = getShapeBounds(shape, context)
  if (!box) return null
  let result = box
  if (shape.type === 'geo') {
    const hand = getHandDrawnContour(shape), margin = strokeWidth(shape.props) / 2
    const round = ({ x, y, width }) => [{ x: x - width / 2, y: y - width / 2 }, { x: x + width / 2, y: y + width / 2 }]
    const points = hand?.outline.flatMap(round) || getShapeContour(shape).outline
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
    result = union([box, ...embedShadow(shape)?.boxes(shape.props, pageRotation(read, shape)) ?? []])
  }
  return result
}
