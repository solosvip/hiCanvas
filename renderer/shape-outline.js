import { getShapeBounds } from './bounds.js'
import { getGeoContour } from './geo-contours.js'
import { getHandDrawnContour } from './hand-drawn.js'
import { curveBetween } from './curve-pieces.js'
import { getStrokeGeometry } from './stroke-geometry.js'

// The line a selected or hovered object gets, in its own coordinates. Nothing
// here measures a shape again: every point comes from the geometry it is drawn
// with. 2026-11-30, isolated legacy (D22–D27): its own overlay canvas read back
// at 400%, one object at a time.
// - Shapes: the plain outline, also when the pen line is dashed. A hand-drawn
//   one follows the same rounded corners but not the wobble. The marks of an
//   x-box and a check-box belong to it. Curves are drawn as the curves (`d`, in
//   the shape's own coordinates), as legacy does (#376); `points` only bound them.
// - Text, note, image, video, frame, bookmark, embed: the box, also when the
//   picture is cropped or missing. Cropped to a circle: the ellipse.
// - Pen, highlight and line: the line down the middle, not its edges, drawn as the
//   curve legacy draws it (#378). A curved line is its exact curves, hand-drawn too (#376).
// - Arrow: its body and heads. The body stops at a closed head and at the label;
//   the label has a box of its own, 4.25 larger all round (24.3/27/32.4/37.8 high
//   labels measured 32.8/35.5/40.9/46.3; twice that at scale 2), as round as
//   the stroke is wide.
// One deliberate difference. Legacy circles a single dot, but the size of that
// circle differs from object to object (two m dots: 5.75 and 6.1 across; two m
// highlights: 23.6 and 28.25). It is the edge of the dot here.
const cornerSteps = 8

const box = ({ w, h }) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]
const closed = points => ({ points, closed: true }), open = points => ({ points, closed: false })
const curved = (points, isClosed, d) => ({ points, closed: isClosed, d })
// A circle-cropped picture: drawn as a real ellipse, sampled it would show its corners at 800%.
const round = ({ rx, ry }) => ({ ellipse: { x: rx, y: ry, rx, ry } })

function roundedBox({ x, y, w, h }, radius) {
  const r = Math.min(radius, w / 2, h / 2)
  return [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]].flatMap(([cx, cy, turn]) =>
    Array.from({ length: cornerSteps + 1 }, (_, i) => {
      const angle = (turn + i / cornerSteps) * Math.PI / 2
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
    }))
}

// The part of a→b inside a convex polygon, as fractions, or null.
function insideRange(a, b, polygon) {
  const direction = polygon.reduce((sum, p, i) => { const q = polygon[(i + 1) % polygon.length]; return sum + p.x * q.y - q.x * p.y }, 0) < 0 ? -1 : 1
  let from = 0, to = 1
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], ex = (q.x - p.x) * direction, ey = (q.y - p.y) * direction
    const start = ex * (a.y - p.y) - ey * (a.x - p.x), step = ex * (b.y - a.y) - ey * (b.x - a.x)
    if (Math.abs(step) < 1e-12) { if (start < 0) return null; continue }
    const t = -start / step
    if (step > 0) from = Math.max(from, t)
    else to = Math.min(to, t)
    if (from >= to) return null
  }
  return [from, to]
}

function outside(points, regions) {
  const result = []
  let piece = []
  const finish = () => { if (piece.length > 1) result.push(open(piece)); piece = [] }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], at = t => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    let kept = 0
    for (const [from, to] of regions.map(region => insideRange(a, b, region)).filter(Boolean).sort((p, q) => p[0] - q[0])) {
      if (from > kept) { if (!piece.length) piece.push(at(kept)); piece.push(at(from)) }
      if (to > kept) { finish(); kept = to }
    }
    if (kept >= 1) continue
    if (!piece.length) piece.push(at(kept))
    piece.push(b)
  }
  finish()
  return result
}

const boxed = shape => { const size = getShapeBounds(shape); return size && size.w > 0 && size.h > 0 ? [closed(box(size))] : [] }
const connection = {
  line: (_shape, geometry) => [curved(geometry.path.points, false, geometry.path.d)],
  arrow(shape, geometry) {
    const label = geometry.label && roundedBox(geometry.label.box, geometry.width), heads = geometry.heads
    const covers = [...heads.filter(head => head.closed).map(head => head.points), ...(label ? [label] : [])]
    // Nothing in the way: the body is drawn as its curves (#377), as legacy draws it.
    // Stopping short of a head or the label, a curved body keeps to its own curves.
    const { path } = geometry
    const exact = piece => path.pieces ? curved(piece.points, false, curveBetween(path.pieces, piece.points[0], piece.points.at(-1))) : piece
    const body = covers.length ? outside(path.points, covers).map(exact) : [curved(path.points, false, path.d)]
    return [...body, ...heads.map(head => ({ points: head.points, closed: head.closed })), ...(label ? [closed(label)] : [])]
  },
}
const outlines = Object.freeze({
  geo(shape) {
    const drawn = getHandDrawnContour(shape)
    if (drawn) return [curved(drawn.center, true, drawn.centerPath), ...drawn.marks.map((mark, i) => curved(mark, false, drawn.markPaths[i]))]
    const contour = getGeoContour(shape.props)
    if (!contour) return []
    return [contour.continuous ? curved(contour.outline, true, contour.path) : closed(contour.outline), ...contour.decorations.map(open)]
  },
  image: shape => shape.props.crop?.isCircle ? boxed(shape).map(() => round({ rx: shape.props.w / 2, ry: shape.props.h / 2 })) : boxed(shape),
  text: boxed, note: boxed, video: boxed, frame: boxed, bookmark: boxed, embed: boxed,
  draw: stroke, highlight: stroke,
})

// Legacy's line down the middle is the same curve the highlighter and solid lines are
// drawn with (#378): through the midpoints, bent at each smoothed point.
function stroke(shape) {
  const geometry = getStrokeGeometry(shape)
  if (!geometry) return []
  return geometry.dot ? [closed(geometry.ring)] : [curved(geometry.center, geometry.closed, geometry.centerPath)]
}

// A list of {points, closed} or {ellipse}. Lines and arrows take their drawing
// geometry from the caller, which already has it; a group has no outline of its own.
export function getShapeOutline(shape, geometry) {
  if (connection[shape.type]) return geometry ? connection[shape.type](shape, geometry) : []
  return outlines[shape.type]?.(shape) || []
}

// An arrow whose label is being typed shows only the label's box.
export const getLabelOutline = (shape, geometry) => geometry?.label ? [closed(roundedBox(geometry.label.box, geometry.width))] : []
