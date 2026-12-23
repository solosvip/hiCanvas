import { grain, mix } from './brush.js'
import { weather } from './poster.js'

// Changing a picture that is only pixels (a photograph, a picture from outside): a part tinted, taken
// away or enlarged inside its outline with soft edges, night, and what falls over the whole picture.
const surface = (w, h) => {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}
export function boundsOf(d) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'path'),
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  element.setAttribute('d', d)
  svg.append(element)
  svg.style.cssText = 'position:absolute;visibility:hidden;width:1px;height:1px'
  document.body.append(svg)
  const { x, y, width, height } = element.getBBox()
  svg.remove()
  return { x, y, w: width, h: height }
}
// The outline as a mask, its edge `soft` wide: drawn small, then large. `grow` widens it, `to` lays it elsewhere.
function mask(d, w, h, soft, { grow = 0, to = [1, 0, 0, 1, 0, 0] } = {}) {
  const scale = 1 / Math.max(1, soft / 2),
    small = surface(w * scale, h * scale),
    ctx = small.getContext('2d'),
    path = new Path2D(d)
  ctx.scale(scale, scale)
  ctx.transform(...to)
  ctx.fill(path)
  if (grow) {
    ctx.lineWidth = grow * 2
    ctx.lineJoin = 'round'
    ctx.stroke(path)
  }
  const full = surface(w, h),
    out = full.getContext('2d')
  out.imageSmoothingQuality = 'high'
  out.drawImage(small, 0, 0, w, h)
  return full
}
function through(ctx, w, h, shapes, paint) {
  const layer = surface(w, h),
    on = layer.getContext('2d')
  paint(on)
  on.globalCompositeOperation = 'destination-in'
  for (const shape of shapes) on.drawImage(shape, 0, 0)
  ctx.drawImage(layer, 0, 0)
}

// What may lie behind something taken away: the hole filled in evenly from all round it, small, to be drawn large.
function behind(source, hole) {
  const k = Math.min(1, 200 / Math.max(source.width, source.height)),
    [w, h] = [Math.max(2, Math.round(source.width * k)), Math.max(2, Math.round(source.height * k))]
  const read = (from, out = surface(w, h)) => {
    const ctx = out.getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(from, 0, 0, w, h)
    return ctx.getImageData(0, 0, w, h)
  }
  const picture = read(source),
    { data } = picture,
    { data: gone } = read(hole),
    value = Float32Array.from(data),
    open = []
  for (let i = 0; i < w * h; i++) if (gone[i * 4 + 3] > 6) open.push(i)
  const at = i => i * 4,
    around = i => {
      const x = i % w
      return [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i >= w ? i - w : i, i < w * (h - 1) ? i + w : i]
    }
  // To begin with, what is to the left of it or above; then every place the mean of the four beside it.
  for (const i of open) for (let c = 0; c < 3; c++) value[at(i) + c] = value[at(i % w ? i - 1 : Math.max(0, i - w)) + c]
  const beside = open.map(around)
  for (let round = 0; round < 220; round++)
    open.forEach((i, n) => {
      const [a, b, c, d] = beside[n]
      for (let k = 0; k < 3; k++) {
        const mean = (value[at(a) + k] + value[at(b) + k] + value[at(c) + k] + value[at(d) + k]) / 4
        value[at(i) + k] += (mean - value[at(i) + k]) * 1.88
      }
    })
  data.set(value)
  const out = surface(w, h)
  out.getContext('2d').putImageData(picture, 0, 0)
  return out
}

// What a part is coloured with: its light and shade stay, a dark colour makes it darker.
function tinted(on, w, h, shape, color) {
  const layer = surface(w, h),
    paint = layer.getContext('2d'),
    [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)),
    light = (r * 0.3 + g * 0.59 + b * 0.11) / 255
  paint.fillStyle = color
  paint.fillRect(0, 0, w, h)
  paint.globalCompositeOperation = 'destination-in'
  paint.drawImage(shape, 0, 0)
  on.save()
  for (const [how, alpha] of [
    ['color', 0.72],
    [light < 0.6 ? 'multiply' : 'soft-light', light < 0.6 ? (0.6 - light) * 1.25 : 0.6],
  ]) {
    on.globalCompositeOperation = how
    on.globalAlpha = Math.min(1, alpha)
    on.drawImage(layer, 0, 0)
  }
  on.restore()
}

// `lit` is asked to add its light once night or day has come over the picture.
export function retouch(ctx, image, w, h, state, regions = [], lit = () => {}) {
  const base = surface(w, h),
    on = base.getContext('2d', { willReadFrequently: true })
  on.drawImage(image, 0, 0, w, h)
  for (const region of regions) {
    const wish = state.parts?.[region.id]
    if (!wish) continue
    const box = boundsOf(region.d),
      near = Math.min(90, Math.min(box.w, box.h) * 0.22),
      { scale = 1, dx = 0, dy = 0 } = wish,
      moved = scale !== 1 || dx || dy
    const before = moved && surface(w, h)
    if (before) before.getContext('2d').drawImage(base, 0, 0)
    if (wish.hidden || (moved && (scale < 1 || dx || dy))) {
      const rest = behind(base, mask(region.d, w, h, near / 2, { grow: near }))
      through(on, w, h, [mask(region.d, w, h, near / 2, { grow: near * 0.7 })], layer => {
        layer.imageSmoothingQuality = 'high'
        layer.drawImage(rest, 0, 0, w, h)
        layer.globalCompositeOperation = 'source-atop'
        grain(layer, w, h, 0.05)
      })
    }
    if (wish.hidden) continue
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2],
      to = [scale, 0, 0, scale, cx * (1 - scale) + dx, cy * (1 - scale) + dy]
    if (moved)
      through(on, w, h, [mask(region.d, w, h, near / 2, { to })], layer => {
        layer.transform(...to)
        layer.drawImage(before, 0, 0)
      })
    if (wish.tint) tinted(on, w, h, mask(region.d, w, h, Math.min(20, near), { to }), wish.tint)
  }
  if (state.time === 'night') {
    on.save()
    on.globalCompositeOperation = 'saturation'
    on.globalAlpha = 0.55
    on.fillStyle = '#808080'
    on.fillRect(0, 0, w, h)
    const g = on.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#1a2850')
    g.addColorStop(0.5, '#3b4a78')
    g.addColorStop(1, '#0f1a36')
    on.globalCompositeOperation = 'multiply'
    on.globalAlpha = 1
    on.fillStyle = g
    on.fillRect(0, 0, w, h)
    on.restore()
  }
  if (state.time === 'day') {
    on.save()
    on.globalCompositeOperation = 'soft-light'
    on.fillStyle = 'rgba(255,255,255,.45)'
    on.fillRect(0, 0, w, h)
    on.restore()
  }
  lit(on)
  const snow = state.weather === 'snow'
  weather(on, w, h, snow ? { ...state, weather: null } : state)
  if (snow) {
    // Out of focus, as a lens sees it.
    const layer = surface(w / 3, h / 3),
      flakes = layer.getContext('2d')
    flakes.scale(1 / 3, 1 / 3)
    weather(flakes, w, h, { weather: 'snow', seed: state.seed })
    on.save()
    on.imageSmoothingQuality = 'high'
    on.globalAlpha = 0.86
    on.drawImage(layer, 0, 0, w, h)
    on.restore()
  }
  if (state.cutout)
    cutOut(
      on,
      w,
      h,
      regions.find(region => region.id === 'sky'),
    )
  ctx.drawImage(base, 0, 0)
}

// The background taken away: the known sky, or what runs in from the corners in nearly one colour.
function cutOut(on, w, h, sky) {
  if (sky) {
    on.save()
    on.globalCompositeOperation = 'destination-out'
    on.drawImage(mask(sky.d, w, h, 8), 0, 0)
    on.restore()
    return
  }
  const sw = 160,
    sh = Math.max(1, Math.round((160 * h) / w)),
    small = surface(sw, sh),
    ctx = small.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(on.canvas, 0, 0, sw, sh)
  const { data } = ctx.getImageData(0, 0, sw, sh),
    out = ctx.createImageData(sw, sh),
    seen = new Uint8Array(sw * sh),
    stack = []
  for (let x = 0; x < sw; x++) stack.push([x, 0, x, 0], [x, sh - 1, x, sh - 1])
  for (let y = 0; y < sh; y++) stack.push([0, y, 0, y], [sw - 1, y, sw - 1, y])
  while (stack.length) {
    const [x, y, px, py] = stack.pop()
    if (x < 0 || y < 0 || x >= sw || y >= sh || seen[y * sw + x]) continue
    const i = (y * sw + x) * 4,
      j = (py * sw + px) * 4
    if (Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]) > 26) continue
    seen[y * sw + x] = 1
    out.data[i + 3] = 255
    stack.push([x + 1, y, x, y], [x - 1, y, x, y], [x, y + 1, x, y], [x, y - 1, x, y])
  }
  ctx.putImageData(out, 0, 0)
  on.save()
  on.globalCompositeOperation = 'destination-out'
  on.imageSmoothingQuality = 'high'
  on.drawImage(small, 0, 0, w, h)
  on.restore()
}

// 调色: light, contrast, colour and warmth, each -100 to 100.
export function adjust(ctx, w, h, { light = 0, contrast = 0, color = 0, warmth = 0 }) {
  if (!light && !contrast && !color && !warmth) return
  const image = ctx.getImageData(0, 0, w, h),
    d = image.data,
    c = 1 + contrast / 140,
    s = 1 + color / 100,
    l = light * 0.9,
    k = warmth * 0.42
  for (let i = 0; i < d.length; i += 4) {
    let r = (d[i] - 128) * c + 128 + l + k,
      g = (d[i + 1] - 128) * c + 128 + l + k * 0.22,
      b = (d[i + 2] - 128) * c + 128 + l - k
    const grey = r * 0.3 + g * 0.59 + b * 0.11
    d[i] = grey + (r - grey) * s
    d[i + 1] = grey + (g - grey) * s
    d[i + 2] = grey + (b - grey) * s
  }
  ctx.putImageData(image, 0, 0)
}

const hues = [
  [12, '红'],
  [40, '橙'],
  [66, '黄'],
  [165, '绿'],
  [200, '青'],
  [255, '蓝'],
  [300, '紫'],
  [340, '粉'],
  [361, '红'],
]
export function colourWord([r, g, b]) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    light = (max + min) / 510,
    gap = max - min
  if (gap < 26) return light > 0.86 ? '白色' : light < 0.16 ? '黑色' : light > 0.55 ? '浅灰' : '深灰'
  const h = (max === r ? ((g - b) / gap) % 6 : max === g ? (b - r) / gap + 2 : (r - g) / gap + 4) * 60
  const name = hues.find(([to]) => (h + 360) % 360 < to)[1]
  return `${light > 0.72 ? '浅' : light < 0.3 ? '深' : ''}${name}色`
}
export { mix, surface }
