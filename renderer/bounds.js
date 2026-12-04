import { strokeWidth } from './geo-metrics.js'
import { noteLabelBox, noteLayout } from './note-layout.js'
import { textLayout } from './text.js'
import { getGeoContour, getGeoSize } from './geo-contours.js'
import { connectionGeometry } from './connection-geometry.js'
import { connectionTarget } from './connection-binding.js'
import { getStrokeGeometry, measureStroke, pointInStroke } from './stroke-geometry.js'
import { geoLabelBox, pointOnGeoText } from './geo-label.js'
import { measureBox, pathDistance, pointInPolygon } from './shape-hit.js'

// An arrow is drawn to the object it is bound to, which this same table measures (it may
// be a line, itself a connection), so the connection modules are handed the table here
// rather than importing it back.
const shapes = {
  bounds: (shape, context) => getShapeBounds(shape, context),
  contour: (shape, context) => getShapeContour(shape, context),
}
export const getConnectionGeometry = (shape, context) => connectionGeometry(shape, context, shapes)
export const getConnectionTarget = (target, context) => connectionTarget(target, context, shapes)

const stored = shape => ({ w: shape.props.w || 0, h: shape.props.h || 0 })
// One registration per supported type. Text shares deterministic line geometry;
// no browser measurement enters this module.
const box = ({ w, h }) => ({ outline: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], decorations: [], ellipse: null })
const textSize = shape => { const { w, h } = textLayout(shape.props); return { w, h } }
const noteSize = shape => { const { w, h } = noteLayout(shape.props); return { w, h } }
// Reports the body, the line around it and the label separately: distance is to
// the line a pointer's reach counts from, ink whether the point is on the drawn
// one, filled whether the inside belongs to the body. A frame's does not.
const boxType = (size, filled = true) => ({ bounds: size, contour: shape => box(size(shape)),
  measure: (shape, point) => ({ ...measureBox(point, size(shape)), filled, ink: false, label: false }),
  hit: (shape, point) => measureBox(point, size(shape)).inside })
const connection = {
  bounds: (shape, context) => getConnectionGeometry(shape, context).bounds,
  contour: (shape, context) => getConnectionGeometry(shape, context).contour,
  hit: (shape, point, tolerance, context) => getConnectionGeometry(shape, context).hit(point, tolerance),
  measure: (shape, point, context) => getConnectionGeometry(shape, context).measure(point),
}
const stroke = { hit: pointInStroke, measure: measureStroke, bounds: shape => getStrokeGeometry(shape)?.bounds, contour: getStrokeGeometry }
const geometryByType = Object.freeze({
  geo: { hit: hitGeo, measure: measureGeo, words: shape => geoLabelBox(shape.props), contour: shape => getGeoContour(shape.props),
    bounds: shape => getGeoContour(shape.props)?.box || getGeoSize(shape.props), box: shape => getGeoSize(shape.props) },
  note: { ...boxType(noteSize), words: shape => noteLabelBox(shape.props) },
  text: { ...boxType(textSize), words: shape => ({ x: 0, y: 0, ...textSize(shape) }) },
  image: boxType(stored),
  video: boxType(stored),
  frame: boxType(stored, false),
  draw: stroke,
  highlight: stroke,
  group: { hit: () => false, measure: () => null, bounds: () => null, contour: () => null },
  line: connection,
  arrow: { ...connection, words: (shape, context) => getConnectionGeometry(shape, context).label?.box },
  embed: boxType(stored),
  bookmark: boxType(stored),
})

// Where an object is seen: what it is selected, snapped, aligned and bound to by.
export function getShapeBounds(shape, context) {
  const size = geometryByType[shape.type]?.bounds(shape, context)
  return size ? { x: 0, y: 0, ...size } : null
}

// The box an object is kept as: its own width and height from its origin, what resizing
// carries. The same as its bounds but for a star or heart, drawn inside it (#380).
export function getShapeBox(shape, context) {
  const type = geometryByType[shape.type]
  return type?.box ? { x: 0, y: 0, ...type.box(shape) } : getShapeBounds(shape, context)
}

export function getShapeContour(shape, context) {
  return geometryByType[shape.type]?.contour(shape, context) || null
}

export function hitTestShape(shape, point, tolerance = 0, context) {
  return geometryByType[shape.type]?.hit(shape, point, tolerance, context) || false
}

// null for what cannot be pointed at itself: a group, an object without a size.
export function getShapeHit(shape, point, context) {
  return geometryByType[shape.type]?.measure(shape, point, context) || null
}

// The place of an object's words: exactly their box, also where nothing is written
// yet. What is no text of the board has none; a frame's name is of the screen.
export function getWordsBox(shape, context) {
  return geometryByType[shape.type]?.words?.(shape, context) || null
}

export function pointOnWords(shape, { x, y }, context) {
  const box = getWordsBox(shape, context)
  return Boolean(box) && x >= box.x && y >= box.y && x <= box.x + box.w && y <= box.y + box.h
}

function measureGeo(shape, point) {
  const { props } = shape, contour = getGeoContour(props)
  if (!contour) return null
  const { outline, decorations } = contour, filled = props.fill !== 'none'
  const distance = Math.min(pathDistance(point, outline, true), ...decorations.map(line => pathDistance(point, line)))
  return { distance, inside: pointInPolygon(point, outline), filled, ink: distance <= strokeWidth(props) / 2, get label() { return pointOnGeoText(props, point) } }
}

function hitGeo(shape, point, tolerance = 0) {
  const hit = measureGeo(shape, point)
  return Boolean(hit) && (hit.filled && hit.inside || hit.distance <= Math.max(strokeWidth(shape.props) / 2, tolerance))
}
