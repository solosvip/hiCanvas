import { freehandInk, pointBox } from './freehand-ink.js'
import { centerPath } from './freehand.js'
import { circle, flattenCenter, highlightDot, highlightPolygon, piecePolygon } from './freehand-polygons.js'
import { strokeOutlines } from './stroke-outline.js'
import { pathDistance } from './shape-hit.js'

const byProps = new WeakMap(), shared = new Map()
// Which records of a stroke hold its geometry: the last two it was asked of. The store keeps the
// last thousand versions of the records, a line being drawn makes one for every move, and with
// each of them holding its own a long line took gigabytes (#837).
const holders = new Map()

function hold(id, props) {
  const held = holders.get(id)
  if (held && held[0].deref() === props) return
  const next = [new WeakRef(props), ...(held || []).filter(ref => ref.deref() && ref.deref() !== props)]
  for (const ref of next.splice(2)) {
    const old = ref.deref()
    if (old) byProps.delete(old)
  }
  holders.set(id, next)
}
const geometryProps = ['size', 'isPen', 'dash', 'isClosed', 'fill', 'scale', 'scaleX', 'scaleY']
// Copies of identical ink can share work too. Bound the strong cache by entries,
// coordinate count and key length; live records use weak keys and need no cleanup.
const sharedLimit = 64, sharedPointLimit = 65536, sharedKeyLimit = 16384
let sharedPoints = 0

function readonlyGeometry(value) {
  if (!value) return value
  for (const list of [value.outline, value.center, value.measured, value.ring, ...value.outlines]) for (const point of list) Object.freeze(point)
  for (const path of value.outlines) Object.freeze(path)
  for (const key of ['outline', 'outlines', 'fill', 'decorations', 'bounds', 'center', 'measured', 'ring', 'ink']) Object.freeze(value[key])
  return Object.freeze(value)
}

// A single tap's dot depends on the object's id (./freehand-ink.js); one encoded point
// is 16 characters.
const tapped = props => props.segments?.length === 1 && props.segments[0].path?.length <= 16

export function getStrokeGeometry(shape) {
  const props = shape.props
  // Records from snapshots may be mutable. Compare values, including each encoded
  // segment, rather than trusting object identity or an unpersisted revision.
  // A stroke still being drawn keeps its last wobble (./freehand-ink.js); unset counts as finished.
  const inputs = [shape.type, ...geometryProps.map(key => props[key]), props.isComplete !== false, tapped(props) ? shape.id : null]
  for (const segment of props.segments || []) inputs.push(segment.type, segment.path)
  const before = byProps.get(props)
  if (before && before.inputs.length === inputs.length && inputs.every((value, i) => Object.is(value, before.inputs[i]))) {
    hold(shape.id, props)
    return before.value
  }
  const simple = inputs.every(value => value == null || ['string', 'boolean'].includes(typeof value) || typeof value === 'number' && Number.isFinite(value))
  const key = simple ? JSON.stringify(inputs) : ''
  let value
  if (key && shared.has(key)) {
    const entry = shared.get(key); shared.delete(key); shared.set(key, entry); value = entry.value
  } else {
    value = readonlyGeometry(buildStrokeGeometry(shape))
    const points = value ? value.outline.length + value.center.length + value.outlines.reduce((sum, list) => sum + list.length, 0) : 0
    // Ink still being drawn is not met again as a copy, and kept here for some dozens of moves it
    // lived long enough to be slow to collect: the memory went up threefold (#837).
    if (key && props.isComplete !== false && key.length <= sharedKeyLimit && points <= sharedPointLimit) {
      shared.set(key, { value, points }); sharedPoints += points
      while (shared.size > sharedLimit || sharedPoints > sharedPointLimit) {
        const oldest = shared.keys().next().value
        sharedPoints -= shared.get(oldest).points; shared.delete(oldest)
      }
    }
  }
  byProps.set(props, { inputs, value })
  hold(shape.id, props)
  return value
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

// What a dashed or dotted line paints, for hit testing: the dashes SVG draws along the
// line (./stroke.js), each with round ends; the gaps stay open. Dashes 2w on, 2w off;
// dots 0.1 on, 2w off (2026-11-25, isolated legacy).
function dashedOutlines(points, radius, dash) {
  const lengths = dash === 'dotted' ? [0.1, radius * 4] : [radius * 4, radius * 4]
  const result = [], close = active => { if (active.length) result.push(...strokeOutlines(active, active.map(() => radius))) }
  let phase = 0, remaining = lengths[0], active = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = distance(a, b)
    let travelled = 0
    while (travelled < length - 1e-8) {
      const step = Math.min(remaining, length - travelled), end = mix(a, b, (travelled + step) / length)
      if (phase === 0) active.push(end)
      remaining -= step; travelled += step
      if (remaining < 1e-8) {
        if (phase === 0) close(active)
        phase = 1 - phase; remaining = lengths[phase]; active = phase === 0 ? [end] : []
      }
    }
  }
  if (phase === 0) close(active)
  return result
}

// What legacy measures a stroke by (2026-12-04, its geometry read back): the smoothed
// points themselves, a line without width, so a level stroke is 0 high and a closed one
// is the polygon through them; a highlighter by its outline (./freehand-polygons.js).
// A stroke legacy counts as a dot (./freehand-ink.js) is 8 points round where it
// starts, as far out as the ink is wide (a marker: half its width); a marker dot of
// more than one point is its 13-point outline. Selection boxes, snapping, alignment and
// the page extent all use it. What is painted (`outlines`, `ring`) is what the pointer hits.
function measure(ink, points, center, outlines) {
  if (!ink.compact) return ink.highlight ? outlines[0] : ink.measured.map(({ point: [x, y] }) => ({ x, y }))
  if (ink.highlight && !ink.single) return highlightDot(points[0], ink.size)
  return circle(points[0], ink.highlight ? ink.base / 2 : ink.base, 8)
}

function buildStrokeGeometry(shape) {
  const props = shape.props, ink = freehandInk(shape)
  if (!ink) return null
  const points = ink.smoothed.map(p => p.point), traced = ink.measured.map(p => p.point)
  const closed = shape.type === 'draw' && !!props.isClosed && !ink.dot && points.length > 2
  // The hover line and what the pointer measures from follow the measured points, as in
  // legacy; for a stylus they start a little further in than the ink (2026-12-04 readings).
  const center = ink.dot ? ink.center : traced.map(([x, y]) => ({ x, y }))
  let outlines
  if (ink.dot) outlines = [circle(ink.points[0], ink.radius, 32)]
  else if (ink.highlight) outlines = [highlightPolygon(ink.smoothed, ink.size)]
  else {
    const line = ink.kind === 'line' && flattenCenter(points, closed), radius = ink.width / 2
    outlines = !line ? ink.pieces.map(piecePolygon) : ['dashed', 'dotted'].includes(ink.dash)
      ? dashedOutlines(closed ? [...line, line[0]] : line, radius, ink.dash) : strokeOutlines(line, line.map(() => radius), closed)
  }
  const measured = measure(ink, points, center, outlines)
  const filled = closed && props.fill !== 'none', fill = filled ? center : []
  const ring = ink.dot ? outlines[0] : [], bounds = pointBox(measured), painted = pointBox([...outlines.flat(), ...measured])
  // How far the ink reaches past the measured box on any side: what is indexed for
  // the pointer has to cover the ink, though the box does not (./spatial-index.js).
  const overhang = Math.max(0, bounds.x - painted.x, bounds.y - painted.y,
    painted.x + painted.w - bounds.x - bounds.w, painted.y + painted.h - bounds.y - bounds.h)
  return {
    ink: Object.freeze({ kind: ink.kind, paths: Object.freeze(ink.paths), width: ink.width, dash: ink.dash, size: ink.size }),
    fillPath: filled ? centerPath(points, true) : null,
    centerPath: ink.dot ? null : centerPath(traced, closed),
    outline: measured, outlines, measured, ring, decorations: [], ellipse: null, fill, center, closed, dot: !!ink.dot, compact: ink.compact,
    bounds, overhang,
  }
}

function inPolygon(points, point) {
  let winding = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i]
    const cross = (b.x - a.x) * (point.y - a.y) - (point.x - a.x) * (b.y - a.y)
    if (a.y <= point.y && b.y > point.y && cross > 0) winding++
    if (a.y > point.y && b.y <= point.y && cross < 0) winding--
  }
  return winding !== 0
}

export function pointInStroke(shape, point, tolerance = 0) {
  const geometry = getStrokeGeometry(shape)
  return !!geometry && [geometry.fill, ...geometry.outlines].some(points => points.length > 0 && (inPolygon(points, point) || pathDistance(point, points, true) <= tolerance))
}

// A pen line is reached from the line down its middle, however thick; a marker
// from its edge.
export function measureStroke(shape, point) {
  const geometry = getStrokeGeometry(shape)
  if (!geometry) return null
  const { center, closed, fill, outlines } = geometry, ink = outlines.some(points => inPolygon(points, point))
  const distance = shape.type === 'highlight' ? Math.min(...outlines.map(points => pathDistance(point, points, true))) : pathDistance(point, center, closed)
  return { distance, inside: closed && inPolygon(center, point), closed, filled: fill.length > 0, ink, label: false }
}
