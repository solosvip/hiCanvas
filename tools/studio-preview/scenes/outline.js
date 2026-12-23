import { box } from './brush.js'

// What is where in a painted picture, seen from the paint itself: each part is painted alone and small, what
// lies over it is taken off, and a smooth line is drawn round the rest.
const across = 300

// How much of a place is a part's (0 to 1): its shine and its shade are not, and leaves close together are one.
export function softened(field, w, h, r = 2) {
  let from = field,
    to = new Float32Array(w * h)
  for (const [step, line, count, lines] of [
    [1, w, w, h],
    [w, 1, h, w],
    [1, w, w, h],
    [w, 1, h, w],
  ]) {
    for (let l = 0; l < lines; l++) {
      const start = l * line,
        at = i => from[start + Math.max(0, Math.min(count - 1, i)) * step]
      let sum = 0
      for (let i = -r; i <= r; i++) sum += at(i)
      for (let i = 0; i < count; i++) {
        to[start + i * step] = sum / (r * 2 + 1)
        sum += at(i + r + 1) - at(i - r)
      }
    }
    ;[from, to] = [to, from === field ? new Float32Array(w * h) : from]
  }
  return from
}

// The loops along which a field passes a half, walked with what is inside always on the same side.
function loops(field, w, h) {
  const wide = w + 2,
    at = (x, y) => (x < 1 || y < 1 || x > w || y > h ? 0 : field[(y - 1) * w + x - 1]),
    next = new Map()
  const between = (x, y, down) => {
    const a = at(x, y),
      b = down ? at(x, y + 1) : at(x + 1, y),
      t = (0.5 - a) / (b - a)
    return down ? [x - 0.5, y - 0.5 + t] : [x - 0.5 + t, y - 0.5]
  }
  for (let y = 0; y <= h; y++)
    for (let x = 0; x <= w; x++) {
      const corners = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)],
        inside = corners.map(value => value > 0.5)
      if (inside.every(one => one === inside[0])) continue
      // The four sides of the square, clockwise from the top; a line goes in where inside turns to outside.
      const sides = [(y * wide + x) * 2, (y * wide + x + 1) * 2 + 1, ((y + 1) * wide + x) * 2, (y * wide + x) * 2 + 1],
        ins = [],
        outs = []
      for (let i = 0; i < 4; i++) if (inside[i] !== inside[(i + 1) % 4]) (inside[i] ? ins : outs).push(i)
      const joined = ins.length > 1 && corners.reduce((sum, value) => sum + value, 0) > 2
      for (const i of ins) next.set(sides[i], sides[ins.length === 1 ? outs[0] : (i + (joined ? 1 : 3)) % 4])
    }
  const out = []
  while (next.size) {
    const [first] = next.keys(),
      points = []
    for (let key = first; next.has(key); ) {
      const cell = key >> 1
      points.push(between(cell % wide, Math.floor(cell / wide), key & 1))
      const on = next.get(key)
      next.delete(key)
      key = on
    }
    out.push(points)
  }
  return out
}
// Its sign tells a loop round something from one round a hole in it.
const areaOf = points =>
  points.reduce((sum, [x, y], i) => {
    const [right, foot] = points[(i + 1) % points.length]
    return sum + x * foot - right * y
  }, 0) / 2

// Fewer points for the same line, none further from it than `near`.
function thinned(points, near) {
  const keep = new Uint8Array(points.length)
  const away = points.map(([x, y]) => Math.hypot(x - points[0][0], y - points[0][1])),
    far = away.indexOf(Math.max(...away))
  const spans = [
    [0, far],
    [far, points.length],
  ]
  keep[0] = keep[far] = 1
  while (spans.length) {
    const [a, b] = spans.pop(),
      p = points[a],
      q = points[b % points.length],
      long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    let worst = near,
      at = -1
    for (let i = a + 1; i < b; i++) {
      const off = Math.abs((q[0] - p[0]) * (points[i][1] - p[1]) - (q[1] - p[1]) * (points[i][0] - p[0])) / long
      if (off > worst) [worst, at] = [off, i]
    }
    if (at < 0) continue
    keep[at] = 1
    spans.push([a, at], [at, b])
  }
  return points.filter((_, i) => keep[i])
}
// A path round the points, each corner taken in a small bend.
export function smooth(points, scale, bend) {
  const at = p => p.map(value => Math.round(value * scale)).join(' '),
    toward = (p, q) => {
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        t = Math.min(0.5, bend / long)
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    }
  return `${points
    .map((p, i) => {
      const before = toward(p, points.at(i - 1)),
        after = toward(p, points[(i + 1) % points.length])
      return `${i ? 'L' : 'M'}${at(before)}Q${at(p)} ${at(after)}`
    })
    .join('')}Z`
}
// Specks are left out, and the small gaps between leaves and stalks.
export function rings(field, w, h, { near = 0.45, speck = 26, gap = 190 } = {}) {
  const all = loops(field, w, h)
      .map(points => ({ points, area: areaOf(points) }))
      .sort((a, b) => Math.abs(b.area) - Math.abs(a.area)),
    most = Math.abs(all[0]?.area ?? 0),
    way = Math.sign(all[0]?.area ?? 1)
  return all
    .filter(({ area }) => (area * way > 0 ? area * way >= Math.max(Math.min(speck, most * 0.2), most * 0.015) : -area * way > gap))
    .map(({ points }) => thinned(points, near))
}

const clearOf = value => Math.max(0, Math.min(1, (value - 0.45) / 0.3)),
  breath = () => new Promise(resolve => setTimeout(resolve))
// The parts of a scene as they show in this state of it. Words are in a box, and make no hole in what is behind.
export async function look(scene, state) {
  const small = across / scene.w,
    w = across,
    h = Math.round(scene.h * small),
    canvas = document.createElement('canvas')
  Object.assign(canvas, { width: w, height: h })
  const ctx = canvas.getContext('2d', { willReadFrequently: true }),
    parts = scene.paint(document.createElement('canvas').getContext('2d'), { ...state, only: ' ' })
  const over = new Float32Array(w * h),
    out = []
  for (const part of parts.reverse()) {
    await breath()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.scale(small, small)
    scene.paint(ctx, { ...state, weather: null, only: part.id })
    const { data } = ctx.getImageData(0, 0, w, h),
      own = new Float32Array(w * h),
      edge = { x: w, y: h, right: 0, foot: 0 },
      ink = { ...edge }
    const reach = (to, i) => {
      const x = i % w,
        y = (i - x) / w
      Object.assign(to, { x: Math.min(to.x, x), y: Math.min(to.y, y), right: Math.max(to.right, x + 1), foot: Math.max(to.foot, y + 1) })
    }
    for (let i = 0; i < own.length; i++) {
      const alpha = data[i * 4 + 3] / 255
      own[i] = clearOf(alpha)
      if (alpha > 0.02) reach(edge, i)
      if (alpha > 0.1) reach(ink, i)
    }
    if (ink.right <= ink.x) continue
    const all = { x: edge.x / small, y: edge.y / small, w: (edge.right - edge.x) / small, h: (edge.foot - edge.y) / small },
      seen = { id: part.id, name: part.name, matrix: [1, 0, 0, 1, 0, 0], all }
    if (part.words) {
      const pad = 12,
        [x, y, right, foot] = [ink.x, ink.y, ink.right, ink.foot].map(value => value / small)
      const d = box(Math.round(x - pad), Math.round(y - pad), Math.round(right - x + pad * 2), Math.round(foot - y + pad * 2), 10)
      out.push({ ...seen, d, covers: (px, py) => px > x - pad && px < right + pad && py > y - pad && py < foot + pad })
      continue
    }
    const field = softened(own, w, h),
      shown = new Float32Array(w * h),
      mine = new Uint8Array(w * h)
    for (let i = 0; i < field.length; i++) {
      const here = Math.min(1, field[i] / 0.7)
      shown[i] = Math.min(here, 1 - over[i])
      mine[i] = here > 0.5 ? 1 : 0
      if (here > over[i]) over[i] = here
    }
    const d = rings(shown, w, h)
      .map(ring => smooth(ring, 1 / small, 2.4))
      .join('')
    if (!d) continue
    const at = (px, py) => Math.floor(py * small) * w + Math.floor(px * small),
      little = mine.reduce((sum, value) => sum + value, 0) < mine.length * 0.08
    out.push({ ...seen, d, little, covers: (px, py) => mine[at(px, py)] === 1 })
  }
  return out.reverse()
}
