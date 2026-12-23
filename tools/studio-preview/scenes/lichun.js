import { circle, clear, curve, down, ellipse, glow, grain, mix, random, ridge, stipple } from './brush.js'
import { painter, posterSize, weather, words } from './poster.js'

const light = {
  day: {
    sky: ['#bcd8cd', '#dfe9d3', '#f8e8c6', '#fbe0b8'],
    sun: '#e4532b',
    halo: '#ffb37a',
    hills: ['#b7d2c2', '#93bda6', '#69a088', '#3d7d69'],
    shade: '#1d5648',
    bank: '#164a40',
    river: ['#fbeed2', '#e9efdc', '#cfe3d6'],
    ink: '#f7f1df',
    soft: '#2c6052',
    leaf: ['#3f8a52', '#7cb35a', '#2f6f4a'],
    bird: '#1b3b38',
    petal: ['#f7b3ac', '#ee7f86', '#fbd6cf'],
    wood: '#4a3a33',
  },
  night: {
    sky: ['#0d2233', '#17394a', '#2b5a60', '#4b7c75'],
    sun: '#fff1cf',
    halo: '#cfe6e0',
    hills: ['#32616a', '#264f58', '#1b3f49', '#12303a'],
    shade: '#081a22',
    bank: '#0a1d25',
    river: ['#8fb7b0', '#4b7c80', '#28525c'],
    ink: '#f7f1df',
    soft: '#b9d5cd',
    leaf: ['#1f5c4b', '#3f7e5d', '#174338'],
    bird: '#07161d',
    petal: ['#d9a3b3', '#b9708a', '#ecc9d2'],
    wood: '#231d22',
  },
}

function willow(ctx, x, y, length, sway, colors, seed) {
  const next = random(seed),
    points = []
  for (let i = 0; i <= 7; i++) {
    const t = i / 7
    points.push([x + Math.sin(t * 2.1) * sway * t, y + length * t])
  }
  ctx.strokeStyle = colors[2]
  ctx.lineWidth = 3.4
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D(curve(points)))
  for (let i = 5; i < 46; i++) {
    const t = i / 46,
      px = x + Math.sin(t * 2.1) * sway * t,
      py = y + length * t,
      side = i % 2 ? 1 : -1,
      r = 13 + next() * 9
    ctx.fillStyle = colors[Math.floor(next() * 3)]
    ctx.fill(new Path2D(ellipse(px + side * r * 0.55, py + r * 0.7, r, 4.4 + next() * 2, side * (1.12 + next() * 0.3) + (side < 0 ? Math.PI : 0))))
  }
}

function swallow(ctx, x, y, s, turn, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.scale(s, s)
  ctx.fillStyle = color
  ctx.fill(
    new Path2D(
      [
        'M40 0C30-8 12-10 0-8C-14-34-44-52-78-56C-52-40-34-20-26-3C-40 0-62 0-86-6C-68 4-52 7-40 7C-56 14-72 24-84 38',
        'C-60 24-40 14-22 12C-14 24-12 46-22 72C2 50 12 26 12 10C24 9 34 6 40 0Z',
      ].join(''),
    ),
  )
  ctx.restore()
}

function blossom(ctx, x, y, r, colors, turn) {
  for (let i = 0; i < 5; i++) {
    const a = turn + i * Math.PI * 0.4
    ctx.fillStyle = colors[i % 2 ? 0 : 2]
    ctx.fill(new Path2D(ellipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.62, r * 0.5, a)))
  }
  ctx.fillStyle = colors[1]
  ctx.fill(new Path2D(circle(x, y, r * 0.26)))
}

export const lichun = {
  id: 'lichun',
  name: '立春',
  ...posterSize,
  title: '立春',
  season: '春',
  paint(ctx, state) {
    const { w, h } = posterSize,
      p = light[state.time === 'night' ? 'night' : 'day'],
      hand = painter(ctx, state)
    hand.part('sky', '天空', `M0 0H${w}V${h}H0Z`, [w / 2, 0], (path, wish) => {
      ctx.fillStyle = down(
        ctx,
        0,
        1040,
        wish.tint ? [mix(wish.tint, '#ffffff', 0.1), mix(wish.tint, '#ffffff', 0.45), mix(wish.tint, '#ffffff', 0.78), p.sky[3]] : p.sky,
      )
      ctx.fill(path)
    })
    const moon = hand.of('sun').swap === 'moon' || (state.time === 'night' && hand.of('sun').swap !== 'sun'),
      disc = moon ? '#fff3d6' : p.sun
    hand.part('sun', moon ? '月亮' : '太阳', circle(842, 404, 126), [842, 404], (path, wish) => {
      const color = wish.tint ?? disc
      glow(ctx, 842, 404, 420, moon ? '#fff6df' : p.halo, 0.62)
      ctx.fillStyle = color
      ctx.fill(path)
      stipple(ctx, path, [716, 278, 252, 252], {
        color: moon ? '#c9b58d' : mix(color, '#7d1f0b', 0.5),
        count: 5200,
        alpha: 0.32,
        size: 2,
        seed: 3,
        where: (x, y) => Math.max(0, x * 0.5 + y * 0.9 - 0.55),
      })
    })
    const heights = [
      [742, 96, 250, 8, 21],
      [826, 92, 210, 9, 5],
      [918, 88, 260, 9, 63],
    ]
    heights.forEach(([y, swell, wave, rough, seed], i) =>
      hand.part(
        `hill${i}`,
        i ? (i === 1 ? '中山' : '近山') : '远山',
        ridge(w, h, { y, swell, wave, rough, seed }),
        [w / 2, y + 200],
        (path, wish) => {
          const color = wish.tint ?? p.hills[i]
          ctx.fillStyle = color
          ctx.fill(path)
          stipple(ctx, path, [0, y - 170, w, 420], {
            color: p.shade,
            count: 26000,
            alpha: 0.16 + i * 0.05,
            size: 2,
            seed: seed + 1,
            where: (x, v) => Math.max(0, 0.85 - v * 1.5),
          })
          ctx.save()
          ctx.clip(path)
          ctx.fillStyle = down(ctx, y - 40, y + 220, [clear(p.sky[2], 0), clear(p.sky[2], 0.5 - i * 0.1)])
          ctx.fillRect(0, y - 40, w, 460)
          ctx.restore()
        },
      ),
    )
    const river = [
      'M700 948C520 978 548 1012 706 1036C900 1066 962 1092 800 1132C606 1180 300 1186 118 1262L0 1312V1600H1200V1262',
      'C1050 1246 1180 1150 1090 1070C1030 1016 860 1000 806 976C784 966 772 954 760 946Z',
    ].join('')
    hand.part('river', '河水', river, [w / 2, 1100], (path, wish) => {
      ctx.fillStyle = wish.tint ?? down(ctx, 940, 1300, p.river)
      ctx.fill(path)
      ctx.save()
      ctx.clip(path)
      ctx.strokeStyle = clear(moon ? '#fff6df' : p.sun, moon ? 0.5 : 0.34)
      ctx.lineCap = 'round'
      const next = random(9)
      for (let i = 0; i < 34; i++) {
        const t = i / 34,
          y = 956 + t * 250,
          span = 26 + t * 120
        ctx.lineWidth = 2 + t * 4
        const x = 792 + (next() - 0.5) * (50 + t * 150)
        ctx.beginPath()
        ctx.moveTo(x - span * next(), y)
        ctx.lineTo(x + span * next(), y)
        ctx.stroke()
      }
      ctx.restore()
    })
    hand.part('bank', '河岸', ridge(w, h, { y: 1226, swell: 40, wave: 330, rough: 10, seed: 34 }), [w / 2, 1400], (path, wish) => {
      ctx.fillStyle = wish.tint ?? p.bank
      ctx.fill(path)
      stipple(ctx, path, [0, 1140, w, 460], {
        color: '#ffffff',
        count: 9000,
        alpha: 0.1,
        size: 2,
        seed: 44,
        where: (x, y) => Math.max(0, 0.5 - y * 1.3),
      })
    })
    hand.part(
      'willow',
      '柳枝',
      'M0 0H640C600 130 560 250 520 330C470 470 430 470 392 420C340 560 300 640 262 560C220 720 170 800 120 700C80 760 40 780 0 760Z',
      [160, 0],
      (_, wish) => {
        const colors = wish.tint ? [wish.tint, mix(wish.tint, '#ffffff', 0.35), mix(wish.tint, '#000000', 0.25)] : p.leaf
        ctx.strokeStyle = p.wood
        ctx.lineCap = 'round'
        ctx.lineWidth = 17
        ctx.stroke(new Path2D('M-20 34C120 60 260 34 380 0'))
        ctx.lineWidth = 9
        ctx.stroke(new Path2D('M170 48C300 70 450 50 560 -10'))
        ;[
          [18, 40, 700, 60, 1],
          [96, 52, 610, 84, 2],
          [172, 54, 690, 50, 3],
          [250, 50, 500, 74, 4],
          [322, 48, 420, 60, 5],
          [398, 40, 380, 66, 6],
          [470, 26, 270, 56, 7],
          [540, 4, 210, 50, 8],
        ].forEach(([x, y, length, sway, seed]) => willow(ctx, x, y, length, sway, colors, seed))
      },
    )
    hand.part('birds', '燕子', 'M520 560L640 500L760 560L700 640L560 640ZM372 700L470 660L560 706L510 772L400 768Z', [600, 600], (_, wish) => {
      swallow(ctx, 640, 566, 0.92, -0.32, wish.tint ?? p.bird)
      swallow(ctx, 470, 712, 0.62, -0.12, wish.tint ?? p.bird)
    })
    hand.part('flowers', '桃花', 'M1200 1010L1060 1040L930 1130L820 1210L900 1260L1060 1230L1200 1300Z', [1200, 1190], (_, wish) => {
      const colors = wish.tint ? [mix(wish.tint, '#ffffff', 0.3), mix(wish.tint, '#000000', 0.15), mix(wish.tint, '#ffffff', 0.6)] : p.petal
      ctx.strokeStyle = p.wood
      ctx.lineCap = 'round'
      ctx.lineWidth = 16
      ctx.stroke(new Path2D('M1230 1270C1130 1220 1040 1190 900 1196'))
      ctx.lineWidth = 9
      ctx.stroke(new Path2D('M1110 1220C1070 1150 1090 1100 1130 1050M1010 1198C980 1160 950 1150 920 1132'))
      ;[
        [1138, 1046, 36],
        [1088, 1112, 42],
        [924, 1130, 34],
        [1002, 1170, 40],
        [896, 1200, 32],
        [1150, 1182, 46],
        [1064, 1218, 38],
        [964, 1226, 26],
        [1186, 1100, 28],
      ].forEach(([x, y, r], i) => blossom(ctx, x, y, r, colors, i * 0.7))
      const next = random(77)
      ctx.fillStyle = colors[0]
      for (let i = 0; i < 16; i++) ctx.fill(new Path2D(ellipse(560 + next() * 560, 760 + next() * 420, 8, 5, next() * 3)))
    })
    if (!state.only) weather(ctx, w, h, state)
    words(ctx, hand, {
      title: '立春',
      place: '二〇二七 · 二月四日',
      term: '01 / 24',
      lines: ['东风解冻', '蛰虫始振', '鱼陟负冰'],
      ink: p.ink,
      soft: state.time === 'night' ? p.soft : p.soft,
    })
    if (!state.only) grain(ctx, w, h, 0.13)
    return hand.regions
  },
}
