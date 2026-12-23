import { mix, noise } from './brush.js'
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
// The outline as a mask, its edge `soft` wide: drawn small, then large.
function mask(d, w, h, soft) {
  const scale = 1 / Math.max(2, soft / 2),
    small = surface(w * scale, h * scale),
    ctx = small.getContext('2d')
  ctx.scale(scale, scale)
  ctx.fill(new Path2D(d))
  const full = surface(w, h),
    out = full.getContext('2d')
  out.imageSmoothingQuality = 'high'
  out.drawImage(small, 0, 0, w, h)
  return full
}
function through(ctx, w, h, shape, paint) {
  const layer = surface(w, h),
    on = layer.getContext('2d')
  paint(on)
  on.globalCompositeOperation = 'destination-in'
  on.drawImage(shape, 0, 0)
  ctx.drawImage(layer, 0, 0)
}

// Each row filled from the colours left and right of the part, as the sky goes on behind the sun.
function healed(on, source, box, w) {
  const left = Math.max(0, Math.floor(box.x) - 6),
    right = Math.min(w - 1, Math.ceil(box.x + box.w) + 6),
    from = Math.max(0, Math.floor(box.y))
  const tall = Math.max(1, Math.min(source.height - from, Math.ceil(box.h))),
    a = source.getContext('2d').getImageData(left, from, 1, tall).data
  const b = source.getContext('2d').getImageData(right, from, 1, tall).data,
    data = on.createImageData(right - left, tall),
    rough = noise(5)
  for (let y = 0; y < tall; y++)
    for (let x = 0; x < right - left; x++) {
      const t = x / (right - left),
        i = (y * (right - left) + x) * 4,
        film = rough(x * 3.7 + y * 91.3, 1) * 5
      for (let k = 0; k < 3; k++) data.data[i + k] = a[y * 4 + k] * (1 - t) + b[y * 4 + k] * t + film
      data.data[i + 3] = 255
    }
  on.putImageData(data, left, from)
}

export function retouch(ctx, image, w, h, state, regions = []) {
  const base = surface(w, h),
    on = base.getContext('2d', { willReadFrequently: true })
  on.drawImage(image, 0, 0, w, h)
  for (const region of regions) {
    const wish = state.parts?.[region.id]
    if (!wish) continue
    const box = boundsOf(region.d),
      near = Math.min(box.w, box.h) * 0.22,
      cx = box.x + box.w / 2,
      cy = box.y + box.h / 2
    if (wish.hidden) {
      const wide = { x: box.x - near * 3, y: box.y - near * 3, w: box.w + near * 6, h: box.h + near * 6 }
      const area = `M${wide.x} ${cy}a${wide.w / 2} ${wide.h / 2} 0 1 0 ${wide.w} 0a${wide.w / 2} ${wide.h / 2} 0 1 0 ${-wide.w} 0Z`
      through(on, w, h, mask(area, w, h, near * 2), layer => healed(layer, base, wide, w))
      continue
    }
    if (wish.scale && wish.scale !== 1) {
      const grown = [
        `M${cx - (box.w / 2) * wish.scale} ${cy}`,
        `a${(box.w / 2) * wish.scale} ${(box.h / 2) * wish.scale} 0 1 0 ${box.w * wish.scale} 0`,
        `a${(box.w / 2) * wish.scale} ${(box.h / 2) * wish.scale} 0 1 0 ${-box.w * wish.scale} 0Z`,
      ].join('')
      const before = surface(w, h)
      before.getContext('2d').drawImage(base, 0, 0)
      through(on, w, h, mask(grown, w, h, near * 1.4), layer => {
        layer.translate(cx, cy)
        layer.scale(wish.scale, wish.scale)
        layer.drawImage(before, -cx, -cy)
      })
    }
    if (wish.tint) {
      const shape = mask(region.d, w, h, Math.min(46, near)),
        layer = surface(w, h),
        paint = layer.getContext('2d')
      paint.fillStyle = wish.tint
      paint.fillRect(0, 0, w, h)
      paint.globalCompositeOperation = 'destination-in'
      paint.drawImage(shape, 0, 0)
      on.save()
      on.globalCompositeOperation = 'color'
      on.globalAlpha = 0.82
      on.drawImage(layer, 0, 0)
      on.globalCompositeOperation = 'soft-light'
      on.globalAlpha = 0.5
      on.drawImage(layer, 0, 0)
      on.restore()
    }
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
  weather(on, w, h, state)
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
