import { decodeStrokePoints } from './stroke-points.js'
import { sampleSegments, strokeOutline, strokeOutlines } from './stroke-outline.js'
import { INK_WIDTHS, strokeRadii } from './stroke-metrics.js'
import { pathDistance } from './shape-hit.js'

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)

const byProps = new WeakMap(), shared = new Map()
const geometryProps = ['size', 'isPen', 'dash', 'isClosed', 'fill', 'scale', 'scaleX', 'scaleY']
// Copies of identical ink can share work too. Bound the strong cache by entries,
// coordinate count and key length; live records use weak keys and need no cleanup.
const sharedLimit = 64, sharedPointLimit = 65536, sharedKeyLimit = 16384
let sharedPoints = 0

function readonlyGeometry(value) {
  if (!value) return value
  for (const point of value.outline) Object.freeze(point)
  for (const path of value.outlines) Object.freeze(path)
  for (const point of value.center) Object.freeze(point)
  for (const key of ['outline', 'outlines', 'fill', 'decorations', 'bounds', 'center']) Object.freeze(value[key])
  return Object.freeze(value)
}

export function getStrokeGeometry(shape) {
  const props = shape.props
  // Records from snapshots may be mutable. Compare values, including each encoded
  // segment, rather than trusting object identity or an unpersisted revision.
  const inputs = [shape.type, ...geometryProps.map(key => props[key])]
  for (const segment of props.segments || []) inputs.push(segment.type, segment.path)
  const before = byProps.get(props)
  if (before && before.inputs.length === inputs.length && inputs.every((value, i) => Object.is(value, before.inputs[i]))) return before.value
  const simple = inputs.every(value => value == null || ['string', 'boolean'].includes(typeof value) || typeof value === 'number' && Number.isFinite(value))
  const key = simple ? JSON.stringify(inputs) : ''
  let value
  if (key && shared.has(key)) {
    const entry = shared.get(key); shared.delete(key); shared.set(key, entry); value = entry.value
  } else {
    value = readonlyGeometry(buildStrokeGeometry(shape))
    const points = value ? value.outline.length + value.center.length : 0
    if (key && key.length <= sharedKeyLimit && points <= sharedPointLimit) {
      shared.set(key, { value, points }); sharedPoints += points
      while (shared.size > sharedLimit || sharedPoints > sharedPointLimit) {
        const oldest = shared.keys().next().value
        sharedPoints -= shared.get(oldest).points; shared.delete(oldest)
      }
    }
  }
  byProps.set(props, { inputs, value })
  return value
}

// 2026-11-25 对照运行中的旧版画面测量：虚线 2w/2w，圆点 0.1/2w，
// 均为圆头、偏移为零。沿平滑后的弧长分段，绘制与命中共用圆头轮廓。
function dashedOutlines(points, radius, dash) {
  if (points.length === 1) return [strokeOutline(points, [radius])]
  const lengths = dash === 'dotted' ? [0.1, radius * 4] : [radius * 4, radius * 4]
  const result = []
  let phase = 0, remaining = lengths[0], active = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = distance(a, b)
    let travelled = 0
    while (travelled < length - 1e-8) {
      const step = Math.min(remaining, length - travelled), end = mix(a, b, (travelled + step) / length)
      if (phase === 0) active.push(end)
      remaining -= step; travelled += step
      if (remaining < 1e-8) {
        if (phase === 0 && active.length) result.push(...strokeOutlines(active, active.map(() => radius)))
        phase = 1 - phase; remaining = lengths[phase]; active = phase === 0 ? [end] : []
      }
    }
  }
  if (phase === 0 && active.length) result.push(...strokeOutlines(active, active.map(() => radius)))
  return result
}

function buildStrokeGeometry(shape) {
  const props = shape.props, segments = []
  let travelled = 0, steps = 0
  for (const segment of props.segments || []) {
    const points = decodeStrokePoints(segment.path).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ ...p, z: Number.isFinite(p.z) ? p.z : 0.5 }))
    for (let i = 1; i < points.length; i++) { travelled += distance(points[i - 1], points[i]); steps++ }
    segments.push({ type: segment.type, points })
  }
  const sampled = sampleSegments(segments)
  if (!sampled.length) return null
  const closed = shape.type === 'draw' && props.isClosed && sampled.length > 2
  if (closed && distance(sampled[0], sampled.at(-1)) > 1e-7) sampled.push({ ...sampled[0] })
  const radii = strokeRadii(shape, sampled, steps ? travelled / steps : 0)
  // 2026-11-25 isolated legacy native drags + pixel cross-sections: scaling
  // the path by 2 keeps draw/highlight thickness, pressure and stored points.
  // Transform the centerline before outlining; scaling an outline also scales
  // its radii and makes rendering and hit testing disagree with that behavior.
  const points = sampled.map(p => ({ ...p, x: p.x * (props.scaleX ?? 1), y: p.y * (props.scaleY ?? 1) }))
  const width = (INK_WIDTHS[props.size] || INK_WIDTHS.m) * Math.abs(props.scale || 1)
  const dashed = shape.type === 'draw' && ['dashed', 'dotted'].includes(props.dash)
  const outlines = dashed ? dashedOutlines(points, width / 2, props.dash) : strokeOutlines(points, radii, closed)
  const center = points.map(({ x, y }) => ({ x, y })), fill = closed && props.fill !== 'none' ? center : []
  const outline = [...outlines.flat(), ...fill]
  const bounds = outline.reduce((b, p) => ({ x: Math.min(b.x, p.x), y: Math.min(b.y, p.y), right: Math.max(b.right, p.x), bottom: Math.max(b.bottom, p.y) }), { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity })
  return { outline, outlines, decorations: [], ellipse: null, fill, center, closed, bounds: { x: bounds.x, y: bounds.y, w: bounds.right - bounds.x, h: bounds.bottom - bounds.y } }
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
  const distance = shape.type === 'highlight' ? Math.min(...outlines.map(points => pathDistance(point, points, true))) : pathDistance(point, center)
  return { distance, inside: closed && inPolygon(center, point), closed, filled: fill.length > 0, ink, label: false }
}
