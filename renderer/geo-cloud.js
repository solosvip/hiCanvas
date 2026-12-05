import { seededIntegers } from './seeded-random.js'

// The cloud (#381): a ring of round bumps, the look the user chose on 2026-12-04 (option one of
// three, drawn at real size beside the legacy cloud). Legacy's bumps are random, seeded by the
// shape's id, and how is not readable from outside; these follow its pattern, not its bumps:
// - as many bumps as legacy draws (2026-12-04, 384 clouds read, every count the same): the
//   length round the box with its shorter ends made half circles, over a bump length of 50, 70,
//   100 or 130 by line size (not by scale) but no more than the shorter side, rounded up; at
//   least six;
// - they sit evenly round a stadium set in 13 % of the shorter side (at most 12 units);
// - where one bump meets the next moves along the stadium by up to 12 % of the spacing and out
//   by up to 4 %, by the shape's id, so clouds differ and each keeps its look;
// - each bump is part of a circle round a point 0.375 of the spacing inside the stadium,
//   so bumps bulge more where the stadium turns;
// - the cloud is then stretched to fill its box: what is selected is what is seen.
const BUMP = { s: 50, m: 70, l: 100, xl: 130 }, FEWEST = 6, INSET = 0.13, MOST_INSET = 12
const ALONG = 0.12, OUT = 0.04, DEPTH = 0.375

// The stadium as runs along its length: each gives the point and the outward direction.
function stadium(w, h) {
  const m = Math.min(INSET * Math.min(w, h), MOST_INSET), iw = w - 2 * m, ih = h - 2 * m, r = Math.min(iw, ih) / 2
  const lx = iw - 2 * r, ly = ih - 2 * r, quarter = Math.PI * r / 2
  const side = (length, [x, y], [dx, dy]) => ({ length, at: s => ({ p: [x + dx * s, y + dy * s], out: [dy, -dx] }) })
  const turn = ([x, y], from) => ({ length: quarter, at: s => {
    const t = from + s / r
    return { p: [x + r * Math.cos(t), y + r * Math.sin(t)], out: [Math.cos(t), Math.sin(t)] }
  } })
  const runs = [side(lx, [m + r, m], [1, 0]), turn([m + r + lx, m + r], -Math.PI / 2), side(ly, [m + iw, m + r], [0, 1]),
    turn([m + r + lx, m + r + ly], 0), side(lx, [m + r + lx, m + ih], [-1, 0]), turn([m + r, m + r + ly], Math.PI / 2),
    side(ly, [m, m + r + ly], [0, -1]), turn([m + r, m + r], Math.PI)]
  const length = runs.reduce((sum, run) => sum + run.length, 0)
  const at = s => {
    let rest = ((s % length) + length) % length
    for (const run of runs) {
      if (rest <= run.length) return run.at(rest)
      rest -= run.length
    }
    return runs[0].at(0)
  }
  return { length, at }
}

// One bump, the circle round `c` from a to b clockwise, in pieces of at most a quarter turn
// that end where the circle is farthest left, right, up or down: the box is their ends.
function arc(a, b, c) {
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]), from = Math.atan2(a[1] - c[1], a[0] - c[0])
  let sweep = Math.atan2(b[1] - c[1], b[0] - c[0]) - from
  if (sweep < 0) sweep += Math.PI * 2
  const cuts = [from]
  for (let quarter = Math.floor(from / (Math.PI / 2)) + 1; quarter * Math.PI / 2 < from + sweep - 1e-9; quarter++) {
    if (quarter * Math.PI / 2 > from + 1e-9) cuts.push(quarter * Math.PI / 2)
  }
  cuts.push(from + sweep)
  const on = t => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]
  return cuts.slice(1).map((to, i) => {
    const start = cuts[i], reach = 4 / 3 * Math.tan((to - start) / 4) * r
    const p = i ? on(start) : a, q = i === cuts.length - 2 ? b : on(to)
    return [p, [p[0] - reach * Math.sin(start), p[1] + reach * Math.cos(start)], [q[0] + reach * Math.sin(to), q[1] - reach * Math.cos(to)], q]
  })
}

function bumpCount(w, h, size) {
  const round = 2 * Math.abs(w - h) + Math.PI * Math.min(w, h)
  return Math.max(FEWEST, Math.ceil(round / Math.min(BUMP[size] || BUMP.m, Math.min(w, h))))
}

// The start, the pieces as [control, control, end] and how many pieces each bump takes.
export function cloud(w, h, id, size) {
  const { length, at } = stadium(w, h), random = seededIntegers(id), count = bumpCount(w, h, size), step = length / count
  const ends = Array.from({ length: count }, (_, i) => {
    const along = random() / 2 ** 31 * ALONG * step, out = random() / 2 ** 31 * OUT * step
    const { p, out: [ox, oy] } = at((i + 0.5) * step + along)
    return [p[0] + ox * out, p[1] + oy * out]
  })
  const bumps = ends.map((a, i) => {
    const b = ends[(i + 1) % count], { p, out } = at((i + 1) * step)
    // The point inside, moved onto the line halfway between a and b, so the circle meets both.
    const inside = [p[0] - out[0] * DEPTH * step, p[1] - out[1] * DEPTH * step], middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1]), across = [-(b[1] - a[1]) / chord, (b[0] - a[0]) / chord]
    const k = (inside[0] - middle[0]) * across[0] + (inside[1] - middle[1]) * across[1]
    return arc(a, b, [middle[0] + across[0] * k, middle[1] + across[1] * k])
  })
  const pieces = bumps.flat(), xs = pieces.map(piece => piece[3][0]), ys = pieces.map(piece => piece[3][1])
  const left = Math.min(...xs), top = Math.min(...ys), wide = Math.max(...xs) - left, tall = Math.max(...ys) - top
  const fit = ([x, y]) => [(x - left) / wide * w, (y - top) / tall * h]
  return { start: fit(ends[0]), pieces: pieces.map(piece => piece.slice(1).map(fit)), bumps: bumps.map(bump => bump.length) }
}
