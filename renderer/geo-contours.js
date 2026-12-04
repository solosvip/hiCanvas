import { CURVE_METRICS, DASH_ENDS } from './geo-metrics.js'
import { flattenCubic, pathPoint, pointBounds, splitCubic } from './connection-path.js'
import { dashPiece, dashPieces, edges } from './dash-pieces.js'

const point = (x, y) => ({ x, y })
const polygon = coordinates => coordinates.map(([x, y]) => point(x, y))
const rectangle = () => polygon([[0, 0], [1, 0], [1, 1], [0, 1]])
const regular = sides => Array.from({ length: sides }, (_, i) => {
  const angle = i * Math.PI * 2 / sides - Math.PI / 2
  return point(Math.cos(angle), Math.sin(angle))
})

function fit(points, w, h) {
  const minX = Math.min(...points.map(p => p.x)), minY = Math.min(...points.map(p => p.y))
  const dx = Math.max(...points.map(p => p.x)) - minX, dy = Math.max(...points.map(p => p.y)) - minY
  return points.map(p => point((p.x - minX) / dx * w, (p.y - minY) / dy * h))
}

// From here on the shapes follow the legacy editor (#278), read on 2026-12-03 from its running
// copy (isolated, offscreen, synthetic board, no source consulted): the public geometry and the
// drawn SVG path of each kind at eight sizes from 50 × 50 to 400 × 400. Each starts where the
// legacy drawing starts and runs the same way, so dashes and hand-drawn ink fall alike.

// The slant of the parallelograms and the trapezoid, and an arrow's head, take 0.38 of the
// shorter side; an arrow's shaft is inset 0.16 of the side across it, at either edge.
const SLANT = 0.38, SHAFT = 0.16
const slant = (w, h) => SLANT * Math.min(w, h)
const rhombus = (w, h, o = slant(w, h)) => polygon([[o, 0], [w, 0], [w - o, h], [0, h]])
const rhombusLeft = (w, h, o = slant(w, h)) => polygon([[0, 0], [w - o, 0], [w, h], [o, h]])
const trapezoid = (w, h, o = slant(w, h)) => polygon([[o, 0], [w - o, 0], [w, h], [0, h]])
const arrows = {
  right: (w, h, o, a, b) => [[0, a], [w - o, a], [w - o, 0], [w, h / 2], [w - o, h], [w - o, b], [0, b]],
  left: (w, h, o, a, b) => [[o, 0], [o, a], [w, a], [w, b], [o, b], [o, h], [0, h / 2]],
  up: (w, h, o, a, b) => [[w / 2, 0], [w, o], [b, o], [b, h], [a, h], [a, o], [0, o]],
  down: (w, h, o, a, b) => [[a, 0], [b, 0], [b, h - o], [w, h - o], [w / 2, h], [0, h - o], [a, h - o]],
}
const arrow = way => (w, h) => {
  const across = way === 'up' || way === 'down' ? w : h
  return polygon(arrows[way](w, h, slant(w, h), SHAFT * across, (1 - SHAFT) * across))
}

// The star: regular, five points, the inner ones at half the outer radius, on an ellipse
// centred at (w / 2, ry), so the top point touches the top edge and the star does not fill its
// box: 0.12 % of the width is left on either side, 0.91 % of the height below. The radii are
// what legacy's box readings give exactly (#380): rx = (1 − cos 18° / 2) w, ry = (1 − (1 +
// sin 54°) / 4) h, the 0.5244717 and 0.5477457 first fitted to its drawn path (#278).
const STAR = Object.freeze({ rx: 1 - Math.cos(Math.PI / 10) / 2, ry: 1 - (1 + Math.sin(3 * Math.PI / 10)) / 4, inner: 0.5 })
function star(w, h) {
  const rx = STAR.rx * w, ry = STAR.ry * h
  return Array.from({ length: 10 }, (_, i) => {
    const angle = i * Math.PI / 5 - Math.PI / 2, reach = i % 2 ? STAR.inner : 1
    return point(w / 2 + rx * reach * Math.cos(angle), ry + ry * reach * Math.sin(angle))
  })
}

// Curved kinds are cubic pieces, as the legacy editor draws them.
const KAPPA = 4 * (Math.SQRT2 - 1) / 3 // A quarter turn as one cubic: 27.6142 of a radius of 50.

// A closed run from `start`; each piece is [end] for a straight side or [control, control, end].
// It is drawn as the exact curves (`path`); `points` follow them to within the tolerance, for
// hits, snaps and bindings.
// As in the legacy drawing, Z closes a straight last side and a curve simply ends at the start.
// `segments` keeps every piece, a straight side of no length too, for the dashes (#379).
function run(w, h, start, pieces) {
  const limit = Math.max(CURVE_METRICS.minimumTolerance, Math.max(w, h) * CURVE_METRICS.relativeTolerance)
  const points = [], words = [`M${pathPoint(point(...start))}`], segments = []
  let from = point(...start), closing = ''
  for (const piece of pieces) {
    const at = piece.map(([x, y]) => point(x, y)), end = at[at.length - 1]
    segments.push([from, ...at])
    if (at.length === 3) {
      const chords = [from]
      flattenCubic(from, at[0], at[1], end, chords, limit)
      points.push(...chords.slice(0, -1))
      words.push(`C${at.map(pathPoint).join(' ')}`)
    } else if (end.x !== from.x || end.y !== from.y) {
      points.push(from)
      if (end.x !== start[0] || end.y !== start[1]) words.push(`L${pathPoint(end)}`)
      else closing = ' Z'
    }
    from = end
  }
  return { points, path: words.join(' ') + closing, segments }
}

// The ellipse: four quarter turns from the middle of the left side, over the top.
function ellipse(w, h) {
  const rx = w / 2, ry = h / 2, kx = KAPPA * rx, ky = KAPPA * ry
  return run(w, h, [0, ry], [
    [[0, ry - ky], [rx - kx, 0], [rx, 0]], [[rx + kx, 0], [w, ry - ky], [w, ry]],
    [[w, ry + ky], [rx + kx, h], [rx, h]], [[rx - kx, h], [0, ry + ky], [0, ry]],
  ])
}

// The stadium: half circles across the shorter side joined by straight sides. A wide or square
// one starts at the foot of its left cap, a tall one at the left end of its top cap.
function oval(w, h) {
  const r = Math.min(w, h) / 2, k = KAPPA * r
  if (w >= h) return run(w, h, [r, h], [
    [[r - k, h], [0, r + k], [0, r]], [[0, r - k], [r - k, 0], [r, 0]], [[w - r, 0]],
    [[w - r + k, 0], [w, r - k], [w, r]], [[w, r + k], [w - r + k, h], [w - r, h]], [[r, h]],
  ])
  return run(w, h, [0, r], [
    [[0, r - k], [r - k, 0], [r, 0]], [[r + k, 0], [w, r - k], [w, r]], [[w, h - r]],
    [[w, h - r + k], [r + k, h], [r, h]], [[r - k, h], [0, h - r + k], [0, h - r]], [[0, r]],
  ])
}

// The heart: from the bottom point up the left side, into the dip, over the right lobe and back,
// in fractions of the box.
const HEART = [
  [[0.375, 0.75], [0, 0.625], [0, 0.3]], [[0, -0.08], [0.4625, -0.08], [0.5, 0.225]],
  [[0.5375, -0.08], [1, -0.08], [1, 0.3]], [[1, 0.625], [0.625, 0.75], [0.5, 1]],
]
const heart = (w, h) => run(w, h, [w / 2, h], HEART.map(piece => piece.map(([x, y]) => [x * w, y * h])))

// What an object's box is measured by (#380): its outline, except where legacy measures a shape
// by points of its own. It takes a heart at ten points along each curve, evenly in the curve's
// time, so the box tops out at the middle of the lobes, 0.5625 % of the height down, a hair
// under the drawn curve's 0.4868 %. The box is the one of these points, at any turn.
const sampled = steps => drawn => drawn.segments.flatMap(segment => segment.length === 4
  ? Array.from({ length: steps }, (_, i) => splitCubic(segment, i / steps)[0][3]) : [segment[0]])

// The cross runs corner to corner; the tick sits in the square on the shorter side, centred.
// Dashed, the cross is four arms from the corners to the middle, each starting clear of its
// corner; the tick is one open line of two segments (legacy, #379).
const TICK = [[0.295, 0.5164], [0.459, 0.7624], [0.7624, 0.2704]]
const cross = (w, h) => [[point(0, 0), point(w, h)], [point(w, 0), point(0, h)]]
function tick(w, h) {
  const side = Math.min(w, h), x = (w - side) / 2, y = (h - side) / 2
  return [TICK.map(([u, v]) => point(x + u * side, y + v * side))]
}
const arms = lines => lines.flatMap(([a, b]) => {
  const middle = point((a.x + b.x) / 2, (a.y + b.y) / 2)
  return [a, b].map(corner => dashPiece([[corner, middle]], [DASH_ENDS.clear, DASH_ENDS.joined]))
})
const chains = lines => lines.flatMap(points => dashPieces(edges(points).map(segment => [segment]), false))

// The cloud differs from the legacy one on purpose: there its bumps are random, seeded by the
// shape's id, and how is not readable from outside. This is an independent silhouette, the
// radial envelope of overlapping ellipses; drawing and point queries share every sample.
const cloudLobes = [[0.5, 0.5, 0.3, 0.24], [0.23, 0.5, 0.22, 0.28], [0.4, 0.3, 0.28, 0.28], [0.63, 0.3, 0.25, 0.25], [0.8, 0.48, 0.21, 0.24], [0.65, 0.7, 0.28, 0.25], [0.35, 0.7, 0.28, 0.25]]
function cloud() {
  return Array.from({ length: CURVE_METRICS.silhouetteSamples }, (_, i) => {
    const angle = i * Math.PI * 2 / CURVE_METRICS.silhouetteSamples, dx = Math.cos(angle), dy = Math.sin(angle)
    let radius = 0
    for (const [cx, cy, rx, ry] of cloudLobes) {
      const x = (0.5 - cx) / rx, y = (0.5 - cy) / ry, vx = dx / rx, vy = dy / ry
      const a = vx * vx + vy * vy, b = 2 * (x * vx + y * vy), c = x * x + y * y - 1, d = b * b - 4 * a * c
      if (d >= 0) radius = Math.max(radius, (-b + Math.sqrt(d)) / (2 * a))
    }
    return point(0.5 + radius * dx, 0.5 + radius * dy)
  })
}

const normalized = factory => (w, h) => fit(factory(), w, h)
// Adding a geometric kind is one registration; callers never switch on kind. A curved outline
// is dashed in runs of so many of its pieces (`dashRuns`), the cloud whole; any other side by side.
const contours = Object.freeze({
  rectangle: { outline: normalized(rectangle) },
  ellipse: { outline: ellipse, ellipse: true, continuous: true, dashRuns: [2, 2] },
  triangle: { outline: normalized(() => polygon([[0.5, 0], [1, 1], [0, 1]])) },
  diamond: { outline: normalized(() => polygon([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]])) },
  pentagon: { outline: normalized(() => regular(5)) },
  hexagon: { outline: normalized(() => regular(6)) },
  octagon: { outline: normalized(() => regular(8)) },
  star: { outline: star },
  rhombus: { outline: rhombus },
  'rhombus-2': { outline: rhombusLeft },
  oval: { outline: oval, continuous: true, dashRuns: [2, 1, 2, 1] },
  trapezoid: { outline: trapezoid },
  'arrow-right': { outline: arrow('right') },
  'arrow-left': { outline: arrow('left') },
  'arrow-up': { outline: arrow('up') },
  'arrow-down': { outline: arrow('down') },
  'x-box': { outline: normalized(rectangle), marks: cross, markDashes: arms },
  'check-box': { outline: normalized(rectangle), marks: tick, markDashes: chains },
  cloud: { outline: normalized(cloud), continuous: true, dashRuns: 'whole' },
  heart: { outline: heart, continuous: true, dashRuns: [1, 1, 1, 1], measuredBy: sampled(10) }
})
const cache = new WeakMap()
export function getGeoSize(props) {
  if (!Object.hasOwn(contours, props.geo)) return null
  return { w: props.w, h: props.h + (props.growY || 0) }
}

export function getGeoContour(props) {
  const size = getGeoSize(props)
  if (!size || size.w <= 0 || size.h <= 0) return null
  const signature = `${props.geo}:${size.w}:${size.h}`
  const previous = cache.get(props)
  if (previous?.signature === signature) return previous.value
  const { w, h } = size, registration = contours[props.geo]
  const freezePoints = points => Object.freeze(points.map(p => Object.freeze(p)))
  const drawn = registration.outline(w, h), outline = drawn.points || drawn
  const measured = registration.measuredBy?.(drawn) || outline
  const value = Object.freeze({
    outline: freezePoints(outline),
    // Where the shape is seen inside its width and height, and the points that tell (#380).
    measured: freezePoints(measured),
    box: Object.freeze(pointBounds(measured)),
    // What the shape's line is drawn along: the exact curves where there are curves.
    path: drawn.path || outline.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ') + ' Z',
    decorations: Object.freeze((registration.marks?.(w, h) || []).map(freezePoints)),
    continuous: !!registration.continuous,
    ellipse: registration.ellipse ? Object.freeze({ rx: w / 2, ry: h / 2 }) : null
  })
  cache.set(props, { signature, value })
  return value
}

// The pieces a dashed or dotted shape is drawn in, outline and marks (#379).
const dashCache = new WeakMap()
export function getGeoDashes(props) {
  const contour = getGeoContour(props)
  if (!contour) return null
  if (dashCache.has(contour)) return dashCache.get(contour)
  const { w, h } = getGeoSize(props), registration = contours[props.geo], drawn = registration.outline(w, h)
  const segments = drawn.segments || edges(contour.outline, true)
  let runs = segments.map(segment => [segment])
  if (registration.dashRuns === 'whole') runs = [segments]
  else if (registration.dashRuns) {
    let next = 0
    runs = registration.dashRuns.map(count => segments.slice(next, next += count))
  }
  const value = Object.freeze([...dashPieces(runs, true), ...(registration.markDashes?.(contour.decorations) || [])])
  dashCache.set(contour, value)
  return value
}
