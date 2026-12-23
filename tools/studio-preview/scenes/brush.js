// What the sample pictures are painted with: outlines as SVG paths (they are also what a mark on the
// picture finds under it), seeded noise, grain and light. Plain Canvas 2D, so the same code runs in
// the page (a picture changed on request) and in the script that writes the starting pictures.
export function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function noise(seed) {
  const next = random(seed),
    values = Array.from({ length: 512 }, () => next() * 2 - 1)
  const one = x => {
    const i = Math.floor(x),
      f = x - i,
      s = f * f * (3 - 2 * f)
    return values[i & 511] * (1 - s) + values[(i + 1) & 511] * s
  }
  return (x, octaves = 4) => {
    let sum = 0,
      gain = 1,
      freq = 1
    for (let o = 0; o < octaves; o++) {
      sum += one(x * freq + o * 37.7) * gain
      gain *= 0.5
      freq *= 2.03
    }
    return sum
  }
}

const n = value => Math.round(value * 10) / 10
export const circle = (x, y, r) => ellipse(x, y, r, r)
export const ellipse = (x, y, rx, ry, turn = 0) => {
  const c = Math.cos(turn) * rx,
    s = Math.sin(turn) * rx,
    deg = n((turn * 180) / Math.PI)
  return `M${n(x - c)} ${n(y - s)}A${n(rx)} ${n(ry)} ${deg} 1 0 ${n(x + c)} ${n(y + s)}A${n(rx)} ${n(ry)} ${deg} 1 0 ${n(x - c)} ${n(y - s)}Z`
}
export const box = (x, y, w, h, r = 0) =>
  r
    ? [
        `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${r} ${r} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}`,
        `A${r} ${r} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${r} ${r} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}`,
        `A${r} ${r} 0 0 1 ${n(x + r)} ${n(y)}Z`,
      ].join('')
    : `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`
export const poly = points => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`
// A smooth line through points, closed if asked.
export function curve(points, closed = false) {
  let d = `M${n(points[0][0])} ${n(points[0][1])}`
  const at = i => (closed ? points[(i + points.length) % points.length] : points[Math.max(0, Math.min(points.length - 1, i))])
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const [a, b] = [0, 1].map(i => p1[i] + (p2[i] - p0[i]) / 6),
      [c, e] = [0, 1].map(i => p2[i] - (p3[i] - p1[i]) / 6)
    d += `C${n(a)} ${n(b)} ${n(c)} ${n(e)} ${n(p2[0])} ${n(p2[1])}`
  }
  return closed ? `${d}Z` : d
}
// A range of hills across the picture down to `floor`: base height, how far it swells and how rough it is.
export function ridge(w, floor, { y, swell, wave, rough = 0, seed, step = 12, from = 0, to = w }) {
  const big = noise(seed),
    small = noise(seed + 91),
    points = []
  for (let x = from; x <= to + step; x += step) points.push([x, y - big(x / wave, 3) * swell - Math.abs(small(x / 34, 3)) * rough])
  return `M${n(from)} ${n(floor)}L${points.map(([x, py]) => `${n(x)} ${n(py)}`).join('L')}L${n(points.at(-1)[0])} ${n(floor)}Z`
}

export const mix = (a, b, t) => {
  const [p, q] = [a, b].map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)))
  return `#${p
    .map((v, i) =>
      Math.round(v + (q[i] - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}
export const clear = (hex, alpha) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},${alpha})`
export function down(ctx, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  stops.forEach((stop, i) => (Array.isArray(stop) ? g.addColorStop(stop[0], stop[1]) : g.addColorStop(i / (stops.length - 1), stop)))
  return g
}
export function glow(ctx, x, y, r, color, alpha = 0.5) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, clear(color, alpha))
  g.addColorStop(0.45, clear(color, alpha * 0.34))
  g.addColorStop(1, clear(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}
// Stippled shade inside an outline: denser where `where(x, y)` says so (0 to 1).
export function stipple(ctx, path, bounds, { color, count, size = 1.6, alpha = 0.5, seed = 7, where }) {
  const next = random(seed),
    [x, y, w, h] = bounds
  ctx.save()
  ctx.clip(path)
  ctx.fillStyle = color
  ctx.globalAlpha = alpha
  for (let i = 0; i < count; i++) {
    const px = x + next() * w,
      py = y + next() * h
    if (next() < where((px - x) / w, (py - y) / h)) {
      const s = size * (0.6 + next() * 0.8)
      ctx.fillRect(px, py, s, s)
    }
  }
  ctx.restore()
}
let tile = null
export function grain(ctx, w, h, amount = 0.1) {
  if (!tile) {
    tile = ctx.canvas.ownerDocument?.createElement('canvas') ?? new OffscreenCanvas(256, 256)
    tile.width = tile.height = 256
    const next = random(20270204),
      paint = tile.getContext('2d'),
      data = paint.createImageData(256, 256)
    for (let i = 0; i < data.data.length; i += 4) {
      const v = 128 + (next() + next() - 1) * 120
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v
      data.data[i + 3] = 255
    }
    paint.putImageData(data, 0, 0)
  }
  ctx.save()
  ctx.globalCompositeOperation = 'overlay'
  ctx.globalAlpha = amount
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}
// Soft edges without a filter (the system's WebKit has none on a canvas): painted small and drawn large.
export function soft(ctx, w, h, blur, paint) {
  const scale = 1 / Math.max(1, blur),
    layer = ctx.canvas.ownerDocument?.createElement('canvas') ?? new OffscreenCanvas(1, 1)
  layer.width = Math.ceil(w * scale)
  layer.height = Math.ceil(h * scale)
  const small = layer.getContext('2d')
  small.scale(scale, scale)
  paint(small)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(layer, 0, 0, w, h)
  ctx.restore()
}
