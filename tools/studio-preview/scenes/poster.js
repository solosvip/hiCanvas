import { box, clear, random } from './brush.js'

// What the four 节气 posters share: one size, the same setting of the words, and a way to paint a part
// that can be asked about by name, moved, scaled, tinted, swapped or left out.
export const posterSize = Object.freeze({ w: 1200, h: 1600 })
const serif = '"Songti SC", "Noto Serif SC", serif',
  sans = '-apple-system, "PingFang SC", sans-serif'

// `part(id, name, d, paint)` paints one part and records what is painted, topmost last: `d` is what it is filled
// by, or about where it is; where it shows is made out of the paint (outline.js). `words`: there is only text in it.
export function painter(ctx, state) {
  const regions = []
  return {
    regions,
    of: id => state.parts?.[id] ?? {},
    part(id, name, d, at, paint, { words = false } = {}) {
      const wish = state.parts?.[id] ?? {}
      if (wish.hidden || (state.cutout && id === 'sky')) return
      if (state.only && state.only !== id) {
        regions.push({ id, name, d, matrix: [1, 0, 0, 1, 0, 0], words })
        return
      }
      const scale = wish.scale ?? 1,
        dx = wish.dx ?? 0,
        dy = wish.dy ?? 0
      const matrix = [scale, 0, 0, scale, at[0] - at[0] * scale + dx, at[1] - at[1] * scale + dy]
      ctx.save()
      ctx.transform(...matrix)
      paint(new Path2D(d), wish)
      ctx.restore()
      regions.push({ id, name, d, matrix, words })
    },
  }
}

// 标题、候语和日期: the title large in the serif at the foot, the three 候 beside it, small print on top.
export function words(ctx, hand, { title, place, term, lines, ink, soft }) {
  const { w, h } = posterSize,
    wish = hand.of('title'),
    text = wish.text ?? title,
    size = 236,
    only = { words: true }
  ctx.textBaseline = 'alphabetic'
  ctx.font = `900 ${size}px ${serif}`
  const width = [...text].reduce((sum, letter) => sum + ctx.measureText(letter).width - 10, 0)
  hand.part(
    'title',
    '标题',
    box(88, h - 336, width + 16, 236),
    [88, h - 100],
    () => {
      ctx.font = `900 ${size}px ${serif}`
      ctx.fillStyle = wish.tint ?? ink
      let x = 92
      for (const letter of text) {
        ctx.fillText(letter, x, h - 134)
        if (wish.bold) {
          ctx.lineWidth = 7
          ctx.lineJoin = 'round'
          ctx.strokeStyle = wish.tint ?? ink
          ctx.strokeText(letter, x, h - 134)
        }
        x += ctx.measureText(letter).width - 10
      }
    },
    only,
  )
  const side = Math.max(620, 92 + width * (wish.scale ?? 1) + 48)
  hand.part(
    'lines',
    '候语',
    box(side - 8, h - 318, 250, 196),
    [side, h - 220],
    () => {
      ctx.font = `500 32px ${serif}`
      ctx.fillStyle = ink
      lines.forEach((line, i) => ctx.fillText([...line].join('\u2006'), side, h - 280 + i * 60))
    },
    only,
  )
  hand.part(
    'term',
    '序号',
    box(w - 226, 78, 150, 60),
    [w - 88, 110],
    () => {
      ctx.font = `600 34px ${sans}`
      ctx.fillStyle = soft
      ctx.textAlign = 'right'
      ctx.fillText(term, w - 88, 122)
      ctx.textAlign = 'left'
    },
    only,
  )
  hand.part(
    'place',
    '日期',
    box(w - 390, h - 172, 310, 56),
    [w - 88, h - 144],
    () => {
      ctx.font = `500 30px ${serif}`
      ctx.fillStyle = ink
      ctx.textAlign = 'right'
      ctx.fillText(place, w - 88, h - 134)
      ctx.textAlign = 'left'
    },
    only,
  )
}

// Weather and light over the whole picture: snow, rain, mist, warmer or cooler, no colour.
export function weather(ctx, w, h, state) {
  const next = random(state.seed ?? 11)
  if (state.weather === 'fog')
    for (let i = 0; i < 5; i++) {
      const y = h * (0.3 + i * 0.12),
        g = ctx.createLinearGradient(0, y - 130, 0, y + 130)
      g.addColorStop(0, 'rgba(255,255,255,0)')
      g.addColorStop(0.5, `rgba(255,255,255,${0.34 + i * 0.05})`)
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, y - 130, w, 260)
    }
  if (state.weather === 'snow')
    for (let i = 0; i < 520; i++) {
      const depth = next(),
        r = 2 + depth * depth * 9
      ctx.fillStyle = `rgba(255,255,255,${0.55 + depth * 0.4})`
      ctx.beginPath()
      ctx.arc(next() * w, next() * h, r, 0, 7)
      ctx.fill()
    }
  if (state.weather === 'rain') {
    ctx.lineCap = 'round'
    for (let i = 0; i < 430; i++) {
      const x = next() * (w + 200) - 100,
        y = next() * h,
        l = 34 + next() * 62
      ctx.strokeStyle = `rgba(255,255,255,${0.18 + next() * 0.4})`
      ctx.lineWidth = 1.4 + next() * 1.8
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - l * 0.24, y + l)
      ctx.stroke()
    }
  }
  if (state.tone) {
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    ctx.fillStyle = state.tone > 0 ? clear('#ff8a1f', Math.min(0.75, state.tone * 0.5)) : clear('#1b6dff', Math.min(0.75, -state.tone * 0.5))
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
  if (state.mono) {
    ctx.save()
    ctx.globalCompositeOperation = 'saturation'
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}
