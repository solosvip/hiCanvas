export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y })
export const mul = (p, n) => ({ x: p.x * n, y: p.y * n })
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const lerp = (a, b, t) => add(a, mul(sub(b, a), t))
export const unit = p => mul(p, 1 / (Math.hypot(p.x, p.y) || 1))
// Curves are written with four decimals, as legacy writes them (#376): the same numbers fill the
// same pixels, where full precision tips an edge pixel by a quarter now and then.
export const pathNumber = value => +value.toFixed(4)
export const pathPoint = p => `${pathNumber(p.x)},${pathNumber(p.y)}`
export const pathOf = (points, close = false) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ') + (close ? ' Z' : '')
export function pointBounds(points) {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 }
  const x = Math.min(...points.map(p => p.x)), y = Math.min(...points.map(p => p.y))
  return { x, y, w: Math.max(...points.map(p => p.x)) - x, h: Math.max(...points.map(p => p.y)) - y }
}
export function segmentDistance(p, a, b) {
  const d = sub(b, a), length = d.x * d.x + d.y * d.y
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / length)) : 0
  return distance(p, lerp(a, b, t))
}

export function polyline(points, d = pathOf(points)) {
  if (!points.length) points = [{ x: 0, y: 0 }]
  const lengths = [0]
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]))
  const length = lengths.at(-1)
  function atDistance(value) {
    const s = Math.max(0, Math.min(length, value))
    const i = Math.max(1, lengths.findIndex(n => n >= s && n > 0))
    if (i >= points.length || !length) return { ...points[0] }
    return lerp(points[i - 1], points[i], (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1))
  }
  return { d, points, lengths, length, bounds: pointBounds(points), at: t => atDistance(t * length), atDistance,
    tangent(t) { const s = t * length, e = Math.max(.01, length * .0001); return unit(sub(atDistance(s + e), atDistance(s - e))) },
    // Where the line, walked from one end, first lies `reach` away from that end in a straight
    // line; the far end when it never does.
    away(fromStart, reach) {
      const run = fromStart ? points : [...points].reverse(), origin = run[0]
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], b = run[i]
        if (distance(origin, b) < reach) continue
        // The farther root of |a + (b - a)t - origin| = reach on this segment.
        const d = sub(b, a), f = sub(a, origin)
        const qa = d.x * d.x + d.y * d.y, qb = 2 * (f.x * d.x + f.y * d.y), qc = f.x * f.x + f.y * f.y - reach * reach
        const t = qa ? (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa) : 0
        return lerp(a, b, Math.max(0, Math.min(1, t)))
      }
      return { ...run.at(-1) }
    },
    slice(start, end) {
      start = Math.max(0, Math.min(length, start)); end = Math.max(start, Math.min(length, end))
      return polyline([atDistance(start), ...points.filter((_, i) => lengths[i] > start && lengths[i] < end), atDistance(end)])
    },
  }
}

// Adaptive subdivision bounds the curve/chord deviation to `tolerance` canvas units: .025 for
// lines; shape outlines pass their own. Pushes every chord end after `a`, through `d`.
export function flattenCubic(a, b, c, d, output, tolerance = .025, depth = 0) {
  if (depth >= 16 || Math.max(segmentDistance(b, a, d), segmentDistance(c, a, d)) <= tolerance) { output.push(d); return }
  const [first, second] = splitCubic([a, b, c, d], .5)
  flattenCubic(...first, output, tolerance, depth + 1)
  flattenCubic(...second, output, tolerance, depth + 1)
}

// A cubic [start, control, control, end] cut at t into the part before and the part after.
export function splitCubic([a, b, c, d], t) {
  const ab = lerp(a, b, t), bc = lerp(b, c, t), cd = lerp(c, d, t)
  const abc = lerp(ab, bc, t), bcd = lerp(bc, cd, t), middle = lerp(abc, bcd, t)
  return [[a, ab, abc, middle], [middle, bcd, cd, d]]
}

export function linePath(props) {
  const points = Object.values(props.points || {}).sort((a, b) => a.index < b.index ? -1 : a.index > b.index ? 1 : 0).map(({ x, y }) => ({ x, y }))
  if (props.spline !== 'cubic' || points.length < 2) return polyline(points)
  // 2026-11-25, running legacy synthetic 2/3/4-point lines: end controls
  // coincide with vertices; interior controls advance 5/24 of the neighbour span.
  const controls = points.map((p, i) => i && i < points.length - 1 ? mul(sub(points[i + 1], points[i - 1]), 5 / 24) : { x: 0, y: 0 })
  const flattened = [points[0]], pieces = []
  let d = `M${pathPoint(points[0])}`
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = add(a, controls[i - 1]), end = points[i], c = sub(end, controls[i])
    d += ` C${[b, c, end].map(pathPoint).join(' ')}`
    pieces.push([a, b, c, end])
    flattenCubic(a, b, c, end, flattened)
  }
  return { ...polyline(flattened, d), pieces }
}

// 2026-12-04, isolated legacy (#377): drawn bodies of unbound arrows, 2 to 1000 long, bends
// -150 to 200, four pen sizes. Under 8 units of bend, whatever the length or pen, the arrow is
// straight. An arc is drawn as cubic pieces, as few as keep each within a quarter turn, all
// turning alike, each with handles 4/3·tan(turn/4) of the radius long. Hits follow the pieces.
export const ARC = Object.freeze({ straightBelow: 8, mostTurn: Math.PI / 2 })
export function arcPath(start, end, bend) {
  const chord = sub(end, start), length = distance(start, end)
  if (Math.abs(bend) < ARC.straightBelow || length < .01) return polyline([start, end])
  const normal = { x: -chord.y / length, y: chord.x / length }, mid = lerp(start, end, .5)
  const center = add(mid, mul(normal, bend / 2 - length * length / (8 * bend))), radius = distance(center, start)
  const angle = Math.atan2(start.y - center.y, start.x - center.x)
  let sweep = Math.atan2(end.y - center.y, end.x - center.x) - angle
  if (bend > 0) { while (sweep >= 0) sweep -= Math.PI * 2 } else { while (sweep <= 0) sweep += Math.PI * 2 }
  const count = Math.ceil(Math.abs(sweep) / ARC.mostTurn - 1e-9), turn = sweep / count, handle = 4 / 3 * Math.tan(turn / 4) * radius
  const on = a => add(center, { x: Math.cos(a) * radius, y: Math.sin(a) * radius })
  const along = a => ({ x: -Math.sin(a) * handle, y: Math.cos(a) * handle })
  const points = [start], pieces = []
  let d = `M${pathPoint(start)}`, from = start
  for (let i = 1; i <= count; i++) {
    const before = angle + turn * (i - 1), after = angle + turn * i
    const to = i === count ? end : on(after)
    const b = add(from, along(before)), c = sub(to, along(after))
    d += ` C${[b, c, to].map(pathPoint).join(' ')}`
    pieces.push([from, b, c, to])
    flattenCubic(from, b, c, to, points)
    from = to
  }
  // Where a circle round either end crosses the arc, on the circle itself, as legacy finds it.
  const away = (fromStart, reach) => {
    const at = fromStart ? angle : angle + sweep, way = fromStart ? Math.sign(sweep) : -Math.sign(sweep)
    return on(at + way * 2 * Math.asin(Math.min(1, reach / (2 * radius))))
  }
  return { ...polyline(points, d), away, pieces, trueLength: radius * Math.abs(sweep) }
}

export function elbowPath(start, end, midPoint = .5, clearance = 0) {
  // Unbound terminals use the dominant chord direction. Bound routing lives in
  // connection-elbow, where the target contours and exit directions are known.
  const dx = end.x - start.x, dy = end.y - start.y
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  if (horizontal) {
    const sign = Math.sign(dx) || 1, a = start.x + sign * clearance, b = end.x - sign * clearance, x = a + (b - a) * midPoint
    return polyline([start, { x, y: start.y }, { x, y: end.y }, end])
  }
  const sign = Math.sign(dy) || 1, a = start.y + sign * clearance, b = end.y - sign * clearance, y = a + (b - a) * midPoint
  return polyline([start, { x: start.x, y }, { x: end.x, y }, end])
}
