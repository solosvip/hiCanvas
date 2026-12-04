// Freehand ink as the legacy editor draws it (#378). Rebuilt on 2026-12-04 from the
// running legacy editor only: about 330 synthetic strokes (straight runs, zigzags,
// turns from 150° to 179° at three rotations, splits, short taps, scales) were drawn
// there and their SVG paths read back; the code below reproduces those strings
// character for character (see tools/freehand-legacy.test.mjs). perfect-freehand
// (MIT) supplied the vocabulary (streamline, simulated pressure, round caps); where the
// legacy ink differs from it, the readings decide. No restricted source was read.
//
// The pipeline: inputs → smoothed stroke points → a width for every point (once, over
// the whole stroke) → the stroke is cut where it doubles back → each piece gets a left
// and a right edge → each piece is written as one closed SVG path.

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
const unit = (from, to) => { const x = from[0] - to[0], y = from[1] - to[1], l = Math.hypot(x, y); return l ? [x / l, y / l] : [0, 0] }

// Inputs whose distance to the last one is under `reach` are dropped (a finished
// stroke's final jitter); the last input itself always stays. Legacy: reach 0.35·size.
// Drops the points right after the first that lie within `reach` of it (never the
// last); the first keeps the highest pressure among them (2026-12-04 stylus readings).
export function trimStart(inputs, reach) {
  let skip = 1, z = inputs[0].z
  while (skip < inputs.length - 1 && Math.hypot(inputs[skip].x - inputs[0].x, inputs[skip].y - inputs[0].y) <= reach) z = Math.max(z, inputs[skip++].z)
  return skip === 1 ? inputs : [{ ...inputs[0], z }, ...inputs.slice(skip)]
}

// Drops the points before the last that lie within `reach` of it, that far included.
export function trimEnd(inputs, reach) {
  const last = inputs.at(-1)
  let keep = inputs.length - 1
  while (keep > 1 && Math.hypot(last.x - inputs[keep - 1].x, last.y - inputs[keep - 1].y) <= reach) keep--
  return keep === inputs.length - 1 ? inputs : [...inputs.slice(0, keep), last]
}

// Stroke points: each one moves `t` of the way from the previous point to its input
// (t = 0.15 + 0.85·(1 − streamline)). Near the start, candidates are dropped until the
// distance travelled reaches `size`; dropped ones do not move the previous point. A
// finished stroke ends exactly on its last input. Every point remembers its input,
// where a reversal later re-anchors it. `spreadPair`: a two-input mouse stroke is first
// spread into five evenly spaced inputs.
export function strokePoints(inputs, { size, t, complete, spreadPair }) {
  let list = inputs.map(p => [p.x, p.y, p.z])
  const spread = () => {
    if (list.length !== 2) return
    const [a, b] = list
    list = [a, ...[1, 2, 3, 4].map(i => [...lerp(a, b, i / 4), b[2]])]
  }
  if (spreadPair) spread()
  if (complete) list.push(list.at(-1))
  if (!spreadPair) spread()
  if (list.length === 1) list.push([list[0][0] + 1, list[0][1] + 1, list[0][2]])
  const first = list[0], points = [{ point: [first[0], first[1]], input: [first[0], first[1]], pressure: first[2] >= 0 ? first[2] : 0.25,
    vector: [1, 1], distance: 0, runningLength: 0 }]
  let previous = points[0], travelled = 0, started = false
  const end = list.length - 1
  for (let i = 1; i < list.length; i++) {
    const point = complete && i === end ? [list[i][0], list[i][1]] : lerp(previous.point, list[i], t)
    if (point[0] === previous.point[0] && point[1] === previous.point[1]) continue
    const step = dist(point, previous.point)
    travelled += step
    if (i < end && !started) {
      if (travelled < size) continue
      started = true
    }
    previous = { point, input: [list[i][0], list[i][1]], pressure: list[i][2] >= 0 ? list[i][2] : 0.5,
      vector: unit(previous.point, point), distance: step, runningLength: travelled }
    points.push(previous)
  }
  points[0].vector = points[1]?.vector || [0, 0]
  return points
}

// Mouse ink: pressure follows speed. Fast steps (long relative to size) thin the
// line, slow ones thicken it; the start averages the first stretch so a stroke does
// not begin fat. Width = size · sin(π/2 · (0.25 + 0.5·pressure)).
const simulate = (pressure, distance, size) => {
  const speed = Math.min(1, distance / size)
  return Math.min(1, pressure + (Math.min(1, 1 - speed) - pressure) * speed * 0.275)
}
export function mouseRadii(points, size) {
  let pressure = points.filter(p => p.runningLength < 5 * size).reduce((acc, p) => (acc + simulate(acc, p.distance, size)) / 2, points[0].pressure)
  return points.map(p => {
    pressure = simulate(pressure, p.distance, size)
    return size * Math.sin(Math.PI / 2 * (0.5 - 0.5 * (0.5 - pressure)))
  })
}

// Pen ink: the reported pressure, eased toward over distance, through `width(p)`. The
// start leans on the first stretch (points within 5·size along the ink): each of them in
// turn pulls it a quarter of the way to its own pressure (#390, 2026-12-04 legacy
// readings: one point at a time pressed harder, its weight in the start was 0.25·0.75ⁿ).
export function penRadii(points, size, width) {
  let pressure = points.filter(p => p.runningLength < 5 * size).reduce((acc, p) => acc + (p.pressure - acc) / 4, points[0].pressure)
  return points.map(p => {
    pressure += (p.pressure - pressure) * 0.275 * Math.min(1, p.distance / size)
    return size * width(pressure)
  })
}

// Where the ink is cut into separately capped pieces. A point where the stroke turns
// back (direction cosine < −0.8) moves onto its own input and both pieces meet there.
// A sharp-ish point (cosine < 0.7) also cuts, where the two steps beside it are short
// against its width: (a² + b²) / r² < 1.52 — the legacy limit lies between 1.49 and 1.54
// (its width model is not exactly this one), so turns right at that limit may differ.
export function partition(points, radii) {
  if (points.length <= 2) return [points]
  const pieces = []
  let piece = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1].point, b = points[i].point, c = points[i + 1].point, turn = dot(unit(b, a), unit(c, b))
    if (turn < -0.8) {
      const elbow = { ...points[i], point: points[i].input }
      piece.push(elbow); pieces.push(piece); piece = [elbow]
      continue
    }
    piece.push(points[i])
    if (turn >= 0.7) continue
    const before = dist(a, b), after = dist(b, c)
    if ((before * before + after * after) / radii[i] ** 2 < 1.52) { pieces.push(piece); piece = [points[i]] }
  }
  piece.push(points.at(-1)); pieces.push(piece)
  return pieces
}

// A cut piece measures its own length from zero; its first point faces the second.
// Every piece but the last drops trailing points closer than 0.2·size (along the ink)
// to its end, and its end then faces the point now before it.
export function preparePiece(piece, size, final) {
  let travelled = 0
  let result = piece.map((p, i) => {
    if (i) travelled += dist(piece[i - 1].point, p.point)
    return { ...p, runningLength: travelled }
  })
  if (result.length > 1) result[0] = { ...result[0], vector: unit(result[0].point, result[1].point) }
  if (!final && result.length > 2) {
    const last = result.at(-1)
    let keep = result.length - 1
    while (keep > 1 && last.runningLength - result[keep - 1].runningLength < 0.2 * size) keep--
    if (keep < result.length - 1) result = [...result.slice(0, keep), { ...last, vector: unit(result[keep - 1].point, last.point) }]
  }
  return result
}

const rotate = ([x, y], [cx, cy], angle) => {
  const s = Math.sin(angle), c = Math.cos(angle), dx = x - cx, dy = y - cy
  return [dx * c - dy * s + cx, dx * s + dy * c + cy]
}

// Points right after the start that lie closer to it than half its width are not drawn;
// the start then faces the first point that is (#390, 2026-12-04: a stylus start pressed
// harder before a straight piece lost the point 5.146 away once the start was 10.34 wide).
function dropCrowdedStart(piece) {
  const [start] = piece
  let skip = 1
  while (skip < piece.length - 1 && dist(piece[skip].point, start.point) < start.radius / 2) skip++
  return skip === 1 ? piece : [{ ...start, vector: unit(start.point, piece[skip].point) }, ...piece.slice(skip)]
}

// The two edges of one piece. `endGap`: points this close to the end (along the ink)
// are left out (0.4 of the ink width for a whole stroke's last piece). At a point whose next step
// turns more than 90° away: below cosine −0.62 a half circle around its input (14
// points, the right edge the same points backwards); otherwise the two edges sit on the
// incoming direction, ahead and behind. Elsewhere each edge point is the width along
// the normal of the blended direction; points closer than 0.62·size to the last kept
// one on the same edge are skipped.
export function edges(piece, size, endGap, smoothing = 0.62) {
  piece = dropCrowdedStart(piece)
  const total = piece.at(-1).runningLength, minimum = (size * smoothing) ** 2, left = [], right = []
  let facing = piece[0].vector, lastLeft = piece[0].point, lastRight = lastLeft, first, radius
  for (let i = 0; i < piece.length; i++) {
    const { point, vector, runningLength } = piece[i], isLast = i === piece.length - 1
    if (!isLast && total - runningLength < endGap) continue
    radius = Math.max(0.01, piece[i].radius)
    first ??= radius
    const next = isLast ? vector : piece[i + 1].vector, turn = isLast ? 1 : dot(vector, next)
    if (!isLast && turn < -0.62) {
      const center = piece[i].input, offset = [facing[1] * radius, -facing[0] * radius], cap = []
      for (let t = 0; t <= 1; t += 1 / 13) cap.push(rotate([center[0] - offset[0], center[1] - offset[1]], center, (Math.PI + 0.0001) * t))
      left.push(...cap); right.push(...[...cap].reverse())
      lastLeft = cap.at(-1); lastRight = cap[0]
      continue
    }
    if (!isLast && turn < 0.2) {
      lastLeft = [point[0] - facing[0] * radius, point[1] - facing[1] * radius]
      lastRight = [point[0] + facing[0] * radius, point[1] + facing[1] * radius]
      left.push(lastLeft); right.push(lastRight)
      continue
    }
    const along = i === 0 || isLast ? vector : [next[0] + (vector[0] - next[0]) * turn, next[1] + (vector[1] - next[1]) * turn]
    const offset = [along[1] * radius, -along[0] * radius]
    const l = [point[0] - offset[0], point[1] - offset[1]], r = [point[0] + offset[0], point[1] + offset[1]]
    if (isLast) { left.push(l); right.push(r); continue }
    if (i <= 1 || (lastLeft[0] - l[0]) ** 2 + (lastLeft[1] - l[1]) ** 2 > minimum) { left.push(l); lastLeft = l }
    if (i <= 1 || (lastRight[0] - r[0]) ** 2 + (lastRight[1] - r[1]) ** 2 > minimum) { right.push(r); lastRight = r }
    facing = vector
  }
  return { left, right, first, last: radius }
}

// Numbers as the legacy SVG writes them: four decimals, trailing zeros dropped.
export const formatNumber = value => String(+value.toFixed(4))
const formatPoint = p => `${formatNumber(p[0])},${formatNumber(p[1])}`
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
// A side of one point is written ` x,y`, as legacy does.
const smooth = side => `${side.slice(1).map((p, i) => formatPoint(mid(side[i], p))).join(' ')} ${formatPoint(side.at(-1))}`

// One piece: along the left edge, a round end, back along the right edge, a round start.
export function edgePath({ left, right, first, last }) {
  const back = [...right].reverse()
  return `M${formatPoint(left[0])} T${smooth(left)} A${formatNumber(last)},${formatNumber(last)} 0 0 1 ${formatPoint(back[0])} `
    + `T${smooth(back)} A${formatNumber(first)},${formatNumber(first)} 0 0 1 ${formatPoint(left[0])} Z`
}

// The line down the middle: quadratic pieces through the midpoints. Open lines end on
// the last point; closed ones run back round to where they began.
export function centerPath(points, closed = false) {
  if (points.length < 2) return ''
  if (points.length === 2) return `M${formatPoint(points[0])} L${formatPoint(points[1])} `
  const count = points.length, at = i => points[i % count]
  if (closed) {
    // Round past the last point and back to the first midpoint, where it began (2026-12-04 readings).
    const mids = Array.from({ length: count - 1 }, (_, k) => formatPoint(mid(at(k + 2), at(k + 3))))
    return `M${formatPoint(mid(at(0), at(1)))} Q${formatPoint(at(1))} ${formatPoint(mid(at(1), at(2)))} T${mids.join(' ')} Z`
  }
  const mids = Array.from({ length: count - 3 }, (_, k) => formatPoint(mid(at(k + 2), at(k + 3))))
  const bends = mids.length ? `T${mids.join(' ')} ` : ''
  return `M${formatPoint(at(0))} Q${formatPoint(at(1))} ${formatPoint(mid(at(1), at(2)))} ${bends}L${formatPoint(at(count - 1))} `
}

// A dot: two half circles, written with full precision as the legacy SVG does.
export const dotPath = ([x, y], r, sweep = 1) => `M ${x} ${y} m -${r}, 0 a ${r},${r} 0 1,${sweep} ${r * 2},0 a ${r},${r} 0 1,${sweep} -${r * 2},0`
