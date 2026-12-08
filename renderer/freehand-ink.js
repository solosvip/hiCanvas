import { decodeStrokePoints } from './stroke-points.js'
import { strokePoints, trimStart, trimEnd, mouseRadii, penRadii, partition, preparePiece, edges, edgePath, centerPath, dotPath } from './freehand.js'
import { INK_WIDTHS, HIGHLIGHT_WIDTHS, penWidth } from './stroke-metrics.js'
import { seededIntegers } from './seeded-random.js'

// What a pen, marker or highlighter record paints, as the legacy editor paints it (#378;
// rules measured on the running legacy editor, see ./freehand.js). The result is data:
// SVG path strings and the smoothed points the selection, hover and arrows follow.
//   kind 'fill'  — the pen's own ink (dash 'draw'): closed outlines, filled.
//   kind 'line'  — solid, dashed, dotted and the highlighter: the line down the middle,
//                  stroked `width` wide with round ends.
//   dot          — one point, or a stroke too short to draw, painted as a round dot.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const smoothing = streamline => 0.15 + (1 - streamline) * 0.85

// The sizes legacy smooths with (S), per kind of ink:
// - pen ink (mouse): S = ink width · scale; it smooths a little more as it grows thick.
// - pen ink (stylus): S = 1 + 1.2 · ink width · scale, smoothing 0.62.
// - solid, dashed, dotted (also with a stylus): the mouse values; drawn S wide.
// - highlighter: S = 1 + its width · scale, smoothing 0.5; drawn its width wide.
export function inkParameters(shape) {
  const p = shape.props, scale = Math.abs(p.scale || 1)
  const ink = INK_WIDTHS[p.size] ?? INK_WIDTHS.m, marker = HIGHLIGHT_WIDTHS[p.size] ?? HIGHLIGHT_WIDTHS.m
  if (shape.type === 'highlight') {
    return { kind: 'line', size: 1 + marker * scale, t: smoothing(0.5), width: marker * scale, highlight: true, base: marker * scale }
  }
  const mouse = ink * scale, mouseT = smoothing(0.64 + 0.1 * clamp((mouse - 9) / 7, 0, 1))
  if (p.dash !== 'draw') return { kind: 'line', size: mouse, t: mouseT, width: mouse, dash: p.dash, base: mouse }
  if (p.isPen) return { kind: 'fill', size: 1 + 1.2 * ink * scale, t: smoothing(0.62), pen: true, base: mouse }
  return { kind: 'fill', size: mouse, t: mouseT, base: mouse }
}

// A Shift-drawn straight piece is stored as its two ends; legacy fills it in when
// drawing it, after stretching it by scaleX/scaleY (2026-12-04 readings): one unit in
// from each end, and between those, points that crowd toward both ends (ease in and
// out), one per 16 units, at least three gaps. A piece that holds more points is drawn
// from its first point to its second; legacy ignores the rest.
// On a stylus line the points it fills in carry their own pressure, whatever the two ends
// hold: 0.825 − 1.3·f², f the share of the way to the nearer end (0.825 one unit in from
// either end, 0.5 halfway). #390, 2026-12-04: stylus pieces 40 to 480 long, alone and
// between other pieces, read back as widths and solved for pressure; every fill point
// within 0.0006. A mouse line's start keeps the stored pressure (its other points' do not count).
const ease = t => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
const fillPressure = share => 0.825 - 1.3 * Math.min(share, 1 - share) ** 2
function straight([a, b], stylus) {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (!length) return [a, b]
  const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length, gaps = Math.max(3, Math.floor(length / 16) - 1)
  const from = { x: a.x + dx, y: a.y + dy }, to = { x: b.x - dx, y: b.y - dy }, result = [a, { ...from, z: stylus ? fillPressure(0) : a.z }]
  for (let k = 1; k < gaps; k++) {
    const e = ease(k / gaps)
    result.push({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: stylus ? fillPressure(e) : 0.5 })
  }
  return [...result, { ...to, z: stylus ? fillPressure(1) : b.z }, b]
}

// Every segment's points in order, the stored pressure kept, stretched by
// scaleX/scaleY: a stretched stroke keeps its width (2026-11-25 legacy drags).
export function inkInputs(props) {
  const sx = props.scaleX ?? 1, sy = props.scaleY ?? 1
  return (props.segments || []).flatMap(segment => {
    const points = decodeStrokePoints(segment.path).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
      .map(p => ({ x: p.x * sx, y: p.y * sy, z: Number.isFinite(p.z) ? p.z : 0.5 }))
    return segment.type === 'straight' && points.length > 1 ? straight(points, !!props.isPen) : points
  })
}

// A single tap's dot is a little larger or smaller from one object to the next. Legacy
// takes the first number seeded with the object's id: size × (1 + n / 2³² / 3).
export const tapJitter = id => 1 + seededIntegers(id)() / 2 ** 32 / 3

// The box around a stroke's points, by a loop: a long stroke has more points than one call
// can take as its arguments (#562).
export function pointBox(points) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y } of points) {
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    if (y > bottom) bottom = y
  }
  return { x: left, y: top, w: right - left, h: bottom - top }
}
const extent = points => { const box = pointBox(points); return Math.max(box.w, box.h) }

// When legacy paints a dot instead of a line (measured, 2026-12-04):
// - one point: always; its size varies by object for pen ink (mouse) and highlighter.
// - pen ink (mouse): every point within a third of S of the others.
// - two points, any other ink: shorter than S once smoothed, i.e. gap · (1 + t) < S.
// - more points: within two thirds of S for a stylus or solid, dashed and dotted ink;
//   a highlighter as for two points.
function isDot(inputs, parameters, travelled) {
  if (inputs.length === 1) return true
  if (parameters.kind === 'fill' && !parameters.pen) return extent(inputs) <= parameters.size / 3
  if (inputs.length === 2 || parameters.highlight) return travelled < parameters.size
  return extent(inputs) < parameters.size * 2 / 3
}

const DOT = Math.sin(Math.PI / 4)
function dot(shape, inputs, parameters) {
  const center = inputs[0], at = [center.x, center.y], jitter = inputs.length === 1 ? tapJitter(shape.id) : 1
  const base = { dot: true, center: [{ x: center.x, y: center.y }], points: [at] }
  if (parameters.kind === 'fill') {
    // A stylus dot takes the hardest press made near where it started (2026-12-04).
    const near = inputs.filter(p => Math.hypot(p.x - center.x, p.y - center.y) <= parameters.size / 3), pressure = Math.max(...near.map(p => p.z))
    const radius = parameters.pen ? parameters.size * penWidth(pressure) : parameters.size * DOT * jitter
    return { ...base, kind: 'fill', radius, paths: [dotPath(at, radius)] }
  }
  const radius = parameters.highlight ? 0.1 : 0.5, width = parameters.width * (parameters.highlight ? jitter : 1)
  return { ...base, kind: 'line', width, dash: parameters.dash, radius: radius + width / 2, paths: [dotPath(at, radius, 0)] }
}

// The pen's own ink: smoothed points, a width for each over the whole stroke, cut
// where it turns back, each piece outlined and written as one closed path.
function filled(points, parameters) {
  const { size, pen } = parameters
  const radii = pen ? penRadii(points, size, penWidth) : mouseRadii(points, size)
  points.forEach((point, i) => { point.radius = radii[i] })
  const pieces = partition(points, radii)
  const shaped = pieces.map((piece, i) => {
    const final = i === pieces.length - 1, prepared = pieces.length > 1 ? preparePiece(piece, size, final) : piece
    // The end leaves out points within 0.4 of the ink's own width (not the stylus's
    // larger size) of it (#390: an extra-large stylus line kept a point 5.6 from its end).
    return edges(prepared, size, final ? 0.4 * parameters.base : 0)
  })
  return { kind: 'fill', pieces: shaped, paths: [shaped.map(edgePath).join('')] }
}

// When legacy measures a stroke as a dot rather than a line (2026-12-04 readings): a
// marker when it paints a dot; any other ink when it spans less than twice its width
// (ink width · scale) across or down, after scaleX/scaleY, though it may paint a line.
const compact = (inputs, parameters, dot) => parameters.highlight ? dot : extent(inputs) < 2 * parameters.base

export function freehandInk(shape) {
  const parameters = inkParameters(shape), inputs = inkInputs(shape.props)
  if (!inputs.length) return null
  const complete = shape.props.isComplete !== false
  // Legacy ignores where the pointer wobbled at the start: points within a third of S of
  // it. A finished stroke drops its last wobble too: points within a third of S of the end.
  const reach = parameters.size / 3, kept = trimStart(inputs, reach)
  const ends = complete ? trimEnd(kept, reach) : kept
  const points = strokePoints(ends, { size: parameters.size, t: parameters.t, complete, spreadPair: parameters.kind === 'fill' && !parameters.pen })
  const painted = isDot(inputs, parameters, points.at(-1).runningLength)
  // A closed solid, dashed or dotted line is drawn round through the start (2026-12-04).
  const closed = shape.type === 'draw' && !!shape.props.isClosed && points.length > 2
  const result = painted ? dot(shape, inputs, parameters) : parameters.kind === 'fill' ? filled(points, parameters)
    : { kind: 'line', width: parameters.width, dash: parameters.dash, paths: [centerPath(points.map(p => p.point), closed)] }
  return { ...parameters, ...result, size: parameters.size, smoothed: points, single: inputs.length === 1, compact: compact(inputs, parameters, painted),
    measured: measuredPoints(inputs, parameters, complete, points) }
}

// The points legacy measures a pen or marker line by are smoothed as the ink is, but
// a two-point pen stroke is not spread first and a stylus line starts after the ink
// width, not its larger size; while a stroke is still being drawn they go one step
// further toward the pointer than the ink (2026-12-04 readings).
function measuredPoints(inputs, parameters, complete, smoothed) {
  const mouse = parameters.kind === 'fill' && !parameters.pen, own = parameters.pen || mouse && inputs.length === 2
  if (!own && complete) return smoothed
  const reach = parameters.size / 3, kept = trimStart(inputs, reach), ends = complete ? trimEnd(kept, reach) : [...kept, kept.at(-1)]
  return strokePoints(ends, { size: own ? parameters.base : parameters.size, t: parameters.t, complete, spreadPair: !own && mouse })
}
