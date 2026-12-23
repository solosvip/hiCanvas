import { circle, clear, down, ellipse, grain, mix, poly, random, ridge, stipple } from './brush.js'
import { painter, posterSize, weather, words } from './poster.js'

const light = {
  day: {
    sky: ['#f6b765', '#f58e5b', '#ec6650', '#d94a4a'],
    sun: '#ffe7b0',
    halo: '#fff0c8',
    far: ['#c9474c', '#a5384a'],
    water: ['#0f5e5c', '#0c4a50', '#083740'],
    glint: '#ffd08a',
    leaf: ['#1f8f6d', '#167358', '#35ab7e', '#0f5a49'],
    vein: '#0c4c3f',
    petal: ['#ff9bab', '#ffc9d2', '#f56f8b'],
    stem: '#1a6d55',
    wing: '#fff4dc',
    body: '#7a1f2f',
    ink: '#fff3dc',
    soft: '#7a2a2c',
  },
  night: {
    sky: ['#10183a', '#28285a', '#5b3b6c', '#8c4a68'],
    sun: '#fff0c9',
    halo: '#ffe3b0',
    far: ['#3a2a56', '#271f45'],
    water: ['#0c2c40', '#0a2133', '#071826'],
    glint: '#ffe3b0',
    leaf: ['#17594f', '#114440', '#24705f', '#0b3335'],
    vein: '#0a2c2f',
    petal: ['#d97f9f', '#f0b4c8', '#b4547f'],
    stem: '#124a43',
    wing: '#d9e4ff',
    body: '#1b1030',
    ink: '#fff3dc',
    soft: '#cdbfe0',
  },
}

// A lotus leaf lying on the water, its notch toward `turn`.
function pad(ctx, x, y, rx, ry, colors, vein, turn, seed) {
  const path = new Path2D(ellipse(x, y, rx, ry))
  ctx.save()
  ctx.fillStyle = clear('#04222a', 0.34)
  ctx.fill(new Path2D(ellipse(x + 6, y + ry * 0.2, rx * 1.02, ry)))
  ctx.fillStyle = colors[0]
  ctx.fill(path)
  stipple(ctx, path, [x - rx, y - ry, rx * 2, ry * 2], {
    color: colors[2],
    count: rx * 26,
    alpha: 0.5,
    size: 2.2,
    seed,
    where: (u, v) => Math.max(0, 1 - v * 1.7),
  })
  ctx.clip(path)
  ctx.strokeStyle = vein
  ctx.lineWidth = Math.max(2, rx / 70)
  ctx.globalAlpha = 0.5
  for (let i = 0; i < 15; i++) {
    const a = turn + 0.28 + (i * (Math.PI * 2 - 0.56)) / 14
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + Math.cos(a) * rx * 0.5, y + Math.sin(a) * ry * 0.5 - ry * 0.06, x + Math.cos(a) * rx, y + Math.sin(a) * ry)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = colors[1]
  ctx.fill(
    new Path2D(
      poly([
        [x, y],
        [x + Math.cos(turn - 0.2) * rx * 1.1, y + Math.sin(turn - 0.2) * ry * 1.1],
        [x + Math.cos(turn + 0.2) * rx * 1.1, y + Math.sin(turn + 0.2) * ry * 1.1],
      ]),
    ),
  )
  ctx.restore()
}
// One held up on its stem, seen from the side.
function raised(ctx, x, y, s, base, colors, vein, stem, seed) {
  ctx.strokeStyle = stem
  ctx.lineWidth = 12 * s
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D(`M${x} ${y + 20 * s}C${x + 26 * s} ${y + 160 * s} ${x - 18 * s} ${base - 120} ${x + 8 * s} ${base}`))
  const d = [
    `M${x - 210 * s} ${y + 34 * s}C${x - 190 * s} ${y - 46 * s} ${x - 96 * s} ${y - 92 * s} ${x} ${y - 84 * s}`,
    `C${x + 104 * s} ${y - 94 * s} ${x + 200 * s} ${y - 40 * s} ${x + 216 * s} ${y + 42 * s}`,
    `C${x + 168 * s} ${y + 18 * s} ${x + 132 * s} ${y + 66 * s} ${x + 84 * s} ${y + 40 * s}`,
    `C${x + 44 * s} ${y + 84 * s} ${x - 10 * s} ${y + 40 * s} ${x - 52 * s} ${y + 62 * s}`,
    `C${x - 98 * s} ${y + 26 * s} ${x - 150 * s} ${y + 72 * s} ${x - 210 * s} ${y + 34 * s}Z`,
  ].join('')
  const path = new Path2D(d)
  ctx.fillStyle = colors[0]
  ctx.fill(path)
  stipple(ctx, path, [x - 216 * s, y - 94 * s, 432 * s, 170 * s], {
    color: colors[2],
    count: 9000 * s,
    alpha: 0.5,
    size: 2.2,
    seed,
    where: (u, v) => Math.max(0, 0.95 - v * 1.4),
  })
  ctx.save()
  ctx.clip(path)
  ctx.strokeStyle = vein
  ctx.globalAlpha = 0.45
  ctx.lineWidth = 3 * s
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath()
    ctx.moveTo(x, y - 34 * s)
    ctx.quadraticCurveTo(x + i * 24 * s, y - 20 * s, x + i * 48 * s, y + 70 * s)
    ctx.stroke()
  }
  ctx.restore()
}
const petalPath = (x, y, l, w, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    at = (u, v) => `${(x + u * c - v * s).toFixed(1)} ${(y + u * s + v * c).toFixed(1)}`
  return `M${at(0, 0)}C${at(l * 0.25, -w)} ${at(l * 0.75, -w * 0.92)} ${at(l, 0)}C${at(l * 0.75, w * 0.92)} ${at(l * 0.25, w)} ${at(0, 0)}Z`
}
function lotus(ctx, x, y, s, colors, stem, base) {
  if (stem) {
    ctx.strokeStyle = stem
    ctx.lineWidth = 11 * s
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D(`M${x} ${y}C${x - 24 * s} ${y + 160 * s} ${x + 22 * s} ${base - 90} ${x - 6} ${base}`))
  }
  const up = -Math.PI / 2
  for (const [spread, l, w, tone] of [
    [1.32, 128, 36, 2],
    [-1.32, 128, 36, 2],
    [0.96, 150, 42, 0],
    [-0.96, 150, 42, 0],
    [0.52, 164, 46, 1],
    [-0.52, 164, 46, 1],
    [0.2, 150, 44, 0],
    [-0.22, 150, 44, 0],
    [0, 168, 46, 1],
  ]) {
    const path = new Path2D(petalPath(x, y + 10 * s, l * s, w * s, up + spread))
    ctx.fillStyle = colors[tone]
    ctx.fill(path)
    stipple(ctx, path, [x - 170 * s, y - 170 * s, 340 * s, 200 * s], {
      color: colors[2],
      count: 1500 * s,
      alpha: 0.42,
      size: 2,
      seed: 30 + l,
      where: (u, v) => Math.max(0, v * 1.2 - 0.42),
    })
  }
}
function dragonfly(ctx, x, y, s, turn, wing, body) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.scale(s, s)
  ctx.fillStyle = clear(wing, 0.78)
  ctx.strokeStyle = clear(body, 0.55)
  ctx.lineWidth = 2
  for (const [a, l, w] of [
    [-1.34, 158, 19],
    [1.34, 158, 19],
    [-1.72, 142, 23],
    [1.72, 142, 23],
  ]) {
    const path = new Path2D(petalPath(6, 0, l, w, a))
    ctx.fill(path)
    ctx.stroke(path)
  }
  ctx.fillStyle = body
  ctx.fill(new Path2D(`${ellipse(6, 0, 34, 13)}${ellipse(-84, 0, 82, 5.5)}${circle(46, 0, 13)}`))
  ctx.restore()
}

export const dashu = {
  id: 'dashu',
  name: '大暑',
  ...posterSize,
  title: '大暑',
  season: '夏',
  paint(ctx, state) {
    const { w, h } = posterSize,
      p = light[state.time === 'night' ? 'night' : 'day'],
      hand = painter(ctx, state)
    hand.part('sky', '天空', `M0 0H${w}V${h}H0Z`, [w / 2, 0], (path, wish) => {
      ctx.fillStyle = down(ctx, 0, 860, wish.tint ? [mix(wish.tint, '#ffffff', 0.2), wish.tint, mix(wish.tint, '#000000', 0.12), p.sky[3]] : p.sky)
      ctx.fill(path)
    })
    const moon = hand.of('sun').swap === 'moon' || (state.time === 'night' && hand.of('sun').swap !== 'sun')
    hand.part('sun', moon ? '月亮' : '太阳', circle(600, 520, 306), [600, 520], (path, wish) => {
      for (const [r, a] of [
        [520, 0.1],
        [446, 0.12],
        [376, 0.16],
      ]) {
        ctx.fillStyle = clear(p.halo, a)
        ctx.fill(new Path2D(circle(600, 520, r)))
      }
      ctx.fillStyle = wish.tint ?? (moon ? '#fff3d6' : p.sun)
      ctx.fill(path)
      stipple(ctx, path, [294, 214, 612, 612], {
        color: moon ? '#c9b58d' : '#f29a4e',
        count: 24000,
        alpha: 0.34,
        size: 2.1,
        seed: 3,
        where: (x, y) => Math.max(0, y * 1.5 - 0.72),
      })
    })
    ;[
      [760, 34, 240, 14, 51],
      [812, 26, 170, 16, 17],
    ].forEach(([y, swell, wave, rough, seed], i) =>
      hand.part(`shore${i}`, i ? '近岸' : '远岸', ridge(w, 900, { y, swell, wave, rough, seed }), [w / 2, 880], (path, wish) => {
        ctx.fillStyle = wish.tint ?? p.far[i]
        ctx.fill(path)
      }),
    )
    hand.part('water', '水面', `M0 866H${w}V${h}H0Z`, [w / 2, h], (path, wish) => {
      ctx.fillStyle = wish.tint ?? down(ctx, 866, 1340, p.water)
      ctx.fill(path)
      const next = random(12)
      ctx.lineCap = 'round'
      for (let i = 0; i < 58; i++) {
        const t = i / 58,
          y = 876 + t * t * 400,
          span = 300 * (1 - t * 0.55)
        ctx.strokeStyle = clear(p.glint, 0.78 - t * 0.55)
        ctx.lineWidth = 3 + t * 6
        const x = 600 + (next() - 0.5) * span * 1.1
        ctx.beginPath()
        ctx.moveTo(x - span * next() * 0.8, y)
        ctx.lineTo(x + span * next() * 0.8, y)
        ctx.stroke()
      }
    })
    const green = wish =>
      wish.tint ? [wish.tint, mix(wish.tint, '#000000', 0.2), mix(wish.tint, '#ffffff', 0.25), mix(wish.tint, '#000000', 0.35)] : p.leaf
    hand.part(
      'leaves',
      '荷叶',
      'M0 700C80 640 220 640 330 700L400 780C420 980 560 1040 700 1030C840 1010 960 920 1010 880C1060 800 1130 800 1200 800V1330H0Z',
      [600, 1300],
      (_, wish) => {
        const c = green(wish)
        raised(ctx, 160, 760, 1.02, 1220, [c[1], c[3], c[0]], p.vein, p.stem, 5)
        raised(ctx, 1062, 872, 0.86, 1220, [c[1], c[3], c[0]], p.vein, p.stem, 6)
        pad(ctx, 470, 1046, 150, 38, c, p.vein, -0.6, 1)
        pad(ctx, 806, 1010, 116, 28, [c[1], c[3], c[0]], p.vein, 2.4, 2)
        pad(ctx, 930, 1128, 214, 60, c, p.vein, 3.5, 3)
        pad(ctx, 172, 1150, 236, 66, [c[1], c[3], c[2]], p.vein, 0.2, 4)
        pad(ctx, 560, 1200, 210, 58, c, p.vein, 3.9, 8)
        pad(ctx, 1130, 1230, 200, 56, [c[1], c[3], c[2]], p.vein, 3.1, 9)
        pad(ctx, 330, 1290, 260, 74, c, p.vein, -0.4, 10)
        pad(ctx, 860, 1300, 250, 68, [c[1], c[3], c[2]], p.vein, 3.7, 11)
      },
    )
    hand.part(
      'lotus',
      '荷花',
      'M250 880L330 760L430 700L520 780L580 890L520 960L330 960ZM700 1010L770 930L850 900L930 950L960 1030L880 1080L760 1070Z',
      [440, 1240],
      (_, wish) => {
        const c = wish.tint ? [wish.tint, mix(wish.tint, '#ffffff', 0.5), mix(wish.tint, '#000000', 0.16)] : p.petal
        lotus(ctx, 414, 918, 1.12, c, p.stem, 1230)
        lotus(ctx, 832, 1056, 0.84, c, null, 0)
      },
    )
    hand.part('dragonfly', '蜻蜓', 'M560 300L700 320L830 250L850 420L760 520L610 500Z', [700, 400], (_, wish) =>
      dragonfly(ctx, 716, 402, 1.02, -0.5, p.wing, wish.tint ?? p.body),
    )
    hand.part('front', '水底', ridge(w, h, { y: 1236, swell: 18, wave: 420, rough: 4, seed: 88 }), [w / 2, h], (path, wish) => {
      ctx.fillStyle = wish.tint ?? mix(p.water[2], '#000000', 0.12)
      ctx.fill(path)
    })
    if (!state.only) weather(ctx, w, h, state)
    words(ctx, hand, {
      title: '大暑',
      place: '二〇二七 · 七月廿三',
      term: '12 / 24',
      lines: ['腐草为萤', '土润溽暑', '大雨时行'],
      ink: p.ink,
      soft: p.soft,
    })
    if (!state.only) grain(ctx, w, h, 0.13)
    return hand.regions
  },
}
