import { edges } from './freehand.js'

// The freehand paths of ./freehand.js as point lists, for what needs the shape rather
// than the drawing: hit testing, arrows that end on a mark, the selection's extent.
// Curves are sampled about every 2 units, which is far below what a pointer can tell.

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const toPoint = ([x, y]) => ({ x, y })
const quad = (out, a, c, b) => {
  const steps = Math.max(1, Math.ceil((Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(b[0] - c[0], b[1] - c[1])) / 2))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, u = 1 - t
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]])
  }
}

// `M p0 Q p1 m12 T m23 … L pn`: the line through the midpoints, bent at each point.
export function flattenCenter(points, closed = false) {
  if (points.length < 3) return points.map(toPoint)
  const out = [], n = points.length, at = i => points[i % n]
  if (closed) {
    out.push(mid(at(0), at(1)))
    for (let i = 1; i <= n; i++) quad(out, mid(at(i - 1), at(i)), at(i), mid(at(i), at(i + 1)))
  } else {
    out.push(points[0])
    quad(out, points[0], points[1], mid(points[1], points[2]))
    for (let i = 2; i < n - 1; i++) quad(out, mid(points[i - 1], points[i]), points[i], mid(points[i], points[i + 1]))
    out.push(points[n - 1])
  }
  return out.map(toPoint)
}

// One edge of an outline piece, `T` from its first point: straight to the first
// midpoint, bent through each point, straight to the last.
function side(points, out) {
  out.push(points[0])
  if (points.length === 1) return
  out.push(mid(points[0], points[1]))
  for (let i = 1; i < points.length - 1; i++) quad(out, mid(points[i - 1], points[i]), points[i], mid(points[i], points[i + 1]))
  out.push(points.at(-1))
}

// SVG's `A r,r 0 0 1 to`, as points (the endpoint parametrisation of the SVG spec).
function arc(out, from, to, radius) {
  const hx = (from[0] - to[0]) / 2, hy = (from[1] - to[1]) / 2, half = Math.hypot(hx, hy)
  if (!half) return
  const r = Math.max(radius, half), k = Math.sqrt(Math.max(0, r * r - half * half)) / half
  const cx = (from[0] + to[0]) / 2 + k * hy, cy = (from[1] + to[1]) / 2 - k * hx
  const start = Math.atan2(from[1] - cy, from[0] - cx)
  let sweep = Math.atan2(to[1] - cy, to[0] - cx) - start
  if (sweep < 0) sweep += Math.PI * 2
  const steps = Math.max(2, Math.ceil(sweep * r / 2))
  for (let i = 1; i <= steps; i++) out.push([cx + r * Math.cos(start + sweep * i / steps), cy + r * Math.sin(start + sweep * i / steps)])
}

// One piece of the pen's own ink, as drawn: left edge, round end, right edge back, round start.
export function piecePolygon({ left, right, first, last }) {
  const out = [], back = [...right].reverse()
  side(left, out); arc(out, left.at(-1), back[0], last)
  side(back, out); arc(out, back.at(-1), left[0], first)
  return out.map(toPoint)
}

// A circle as `count` points, the first at angle 0.
export const circle = ([x, y], radius, count) => Array.from({ length: count }, (_, i) =>
  ({ x: x + radius * Math.cos(i / count * Math.PI * 2), y: y + radius * Math.sin(i / count * Math.PI * 2) }))

const rotate = ([x, y], [cx, cy], angle) => {
  const s = Math.sin(angle), c = Math.cos(angle), dx = x - cx, dy = y - cy
  return [dx * c - dy * s + cx, dx * s + dy * c + cy]
}

// What legacy measures a highlighter by (2026-12-04, its geometry read back point for
// point): the outline of the smoothed line at half of S wide all along, edge points at
// least half of S apart, a round end of 1.5 turns in 29 steps and a round start in 8.
export function highlightPolygon(points, size) {
  const radius = size / 2, { left, right } = edges(points.map(p => ({ ...p, radius })), size, 0, 0.5)
  const first = points[0].point, last = points.at(-1).point, [vx, vy] = points.at(-1).vector, fixed = Math.PI + 0.0001
  const start = [last[0] - vy * radius, last[1] + vx * radius], end = [], begin = []
  for (let t = 1 / 29; t < 1; t += 1 / 29) end.push(rotate(start, last, fixed * 3 * t))
  for (let t = 1 / 8; t <= 1; t += 1 / 8) begin.push(rotate(right[0], first, fixed * t))
  return [...left, ...end, ...[...right].reverse(), ...begin].map(toPoint)
}

// What legacy measures a marker dot by when more than one point was drawn: 13 points
// round the first, S·sin(π/4) out, the first a little over a thirteenth of a turn on
// from straight up-right (2026-12-04 readings).
export function highlightDot([x, y], size) {
  const radius = size * Math.sin(Math.PI / 4), start = -Math.PI / 4
  return Array.from({ length: 13 }, (_, i) => {
    const angle = start + (Math.PI + 0.0001) * 2 * (i + 1) / 13
    return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) }
  })
}
