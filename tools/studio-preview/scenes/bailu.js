import { circle, clear, curve, down, ellipse, glow, grain, mix, random, ridge, stipple } from './brush.js'
import { painter, posterSize, weather, words } from './poster.js'

const light = {
  day: {
    sky: ['#5a6fa3', '#8d92b8', '#d3a9ad', '#f3cdb0', '#fbe3c4'],
    moon: '#fff6e2',
    halo: '#fff1d6',
    hills: ['#a598bd', '#84799f', '#615a80'],
    shade: '#3c3760',
    water: ['#f0cdb6', '#b9a4b9', '#6f6d95', '#3a3e68'],
    mist: '#fdeedd',
    reed: ['#2e2a4f', '#4a416b', '#251f42'],
    plume: ['#ffe9c9', '#f2c99b', '#fff5e4'],
    boat: '#28233f',
    lamp: '#ffb347',
    ink: '#fff4e2',
    soft: '#f6ecff',
    bank: '#1f1b38',
  },
  night: {
    sky: ['#0b1030', '#1b2450', '#38406f', '#5f5f8a', '#8a809c'],
    moon: '#fff6e2',
    halo: '#dfe6ff',
    hills: ['#444b78', '#323a64', '#232a4e'],
    shade: '#10142f',
    water: ['#77789f', '#4a5280', '#272f58', '#141a38'],
    mist: '#c8cee8',
    reed: ['#0e1130', '#1c2146', '#090b22'],
    plume: ['#cfd2ea', '#a3a8cc', '#e9ebfa'],
    boat: '#080a1e',
    lamp: '#ffc266',
    ink: '#fff4e2',
    soft: '#cfd6f5',
    bank: '#080a1c',
  },
}

function goose(ctx, x, y, s, turn, flap, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.scale(s, s)
  ctx.fillStyle = color
  ctx.fill(
    new Path2D(
      [
        `M58-4C44-8 30-6 18-5C6-24-14-${40 + flap}-40-${50 + flap}C-30-30-22-16-14-4C-32-2-48 2-60 8C-44 10-28 9-12 6`,
        `C-4 ${18 - flap * 0.3}-6 ${30 - flap * 0.4}-14 ${46 - flap * 0.5}C10 ${34 - flap * 0.3} 20 18 22 4`,
        `C36 3 50 1 58-4Z`,
      ].join(''),
    ),
  )
  ctx.restore()
}
function reed(ctx, x, base, height, lean, colors, plume, seed, thick) {
  const next = random(seed),
    top = [x + lean, base - height],
    points = [[x, base], [x + lean * 0.16, base - height * 0.4], [x + lean * 0.5, base - height * 0.76], top]
  ctx.strokeStyle = colors[seed % 3]
  ctx.lineCap = 'round'
  ctx.lineWidth = thick
  ctx.stroke(new Path2D(curve(points)))
  for (const t of [0.26, 0.46, 0.62]) {
    const lx = x + lean * t * t,
      ly = base - height * t,
      side = next() > 0.5 ? 1 : -1
    ctx.lineWidth = thick * 0.9
    ctx.stroke(new Path2D(`M${lx} ${ly}C${lx + side * 34} ${ly - 60} ${lx + side * 74} ${ly - 74} ${lx + side * 118} ${ly - 34 + next() * 40}`))
  }
  const angle = Math.atan2(-height * 0.24, lean * 0.5)
  for (let i = 0; i < 64; i++) {
    const t = i / 64,
      cx = top[0] - Math.cos(angle) * t * height * 0.26,
      cy = top[1] - Math.sin(angle) * t * height * 0.26,
      spread = (5 + t * 26) * (next() - 0.5) * 2
    ctx.fillStyle = plume[Math.floor(next() * 3)]
    ctx.globalAlpha = 0.9
    ctx.fill(new Path2D(ellipse(cx + spread * 0.8, cy + Math.abs(spread) * 0.5, 14 + t * 5, 2.8, angle + (spread > 0 ? 2.5 : -2.5) * 0.22 + Math.PI)))
  }
  ctx.globalAlpha = 1
}

export const bailu = {
  id: 'bailu',
  name: '白露',
  ...posterSize,
  title: '白露',
  season: '秋',
  paint(ctx, state) {
    const { w, h } = posterSize,
      p = light[state.time === 'night' ? 'night' : 'day'],
      hand = painter(ctx, state)
    hand.part('sky', '天空', `M0 0H${w}V${h}H0Z`, [w / 2, 0], (path, wish) => {
      ctx.fillStyle = down(
        ctx,
        0,
        940,
        wish.tint ? [wish.tint, mix(wish.tint, '#ffffff', 0.3), mix(wish.tint, '#ffffff', 0.6), p.sky[3], p.sky[4]] : p.sky,
      )
      ctx.fill(path)
    })
    const sun = hand.of('sun').swap === 'sun'
    hand.part('sun', sun ? '太阳' : '月亮', circle(388, 392, 196), [388, 392], (path, wish) => {
      const color = wish.tint ?? (sun ? '#ef6a3a' : p.moon)
      glow(ctx, 388, 392, 560, sun ? '#ffb37a' : p.halo, 0.62)
      ctx.fillStyle = color
      ctx.fill(path)
      ctx.save()
      ctx.clip(path)
      ctx.fillStyle = clear(sun ? '#b8341a' : '#e4cfae', 0.3)
      for (const [x, y, rx, ry, a] of [
        [330, 330, 66, 40, 0.4],
        [440, 420, 80, 52, -0.3],
        [360, 470, 48, 26, 0.2],
        [462, 318, 34, 22, 0],
      ])
        ctx.fill(new Path2D(ellipse(x, y, rx, ry, a)))
      ctx.restore()
      stipple(ctx, path, [192, 196, 392, 392], {
        color: sun ? '#7d1f0b' : '#cbb28a',
        count: 12000,
        alpha: 0.3,
        size: 2,
        seed: 3,
        where: (x, y) => Math.max(0, x * 0.6 + y * 0.8 - 0.62),
      })
    })
    hand.part('geese', '大雁', 'M600 250L1010 180L1060 330L860 420L700 390Z', [860, 300], (_, wish) => {
      ;[
        [1000, 236, 0.74, 0],
        [930, 268, 0.66, 14],
        [868, 300, 0.62, 4],
        [806, 336, 0.58, 18],
        [938, 196, 0.6, 10],
        [866, 186, 0.54, 0],
        [798, 182, 0.5, 16],
      ].forEach(([x, y, s, flap]) => goose(ctx, x, y, s, -0.12, flap, wish.tint ?? p.reed[0]))
    })
    ;[
      [776, 74, 260, 10, 14],
      [838, 58, 220, 10, 71],
      [880, 34, 170, 11, 29],
    ].forEach(([y, swell, wave, rough, seed], i) =>
      hand.part(`hill${i}`, ['远山', '中山', '近山'][i], ridge(w, 960, { y, swell, wave, rough, seed }), [w / 2, 930], (path, wish) => {
        ctx.fillStyle = wish.tint ?? p.hills[i]
        ctx.fill(path)
        stipple(ctx, path, [0, y - 90, w, 250], {
          color: p.shade,
          count: 16000,
          alpha: 0.2,
          size: 2,
          seed: seed + 1,
          where: (x, v) => Math.max(0, 0.8 - v * 1.6),
        })
        ctx.save()
        ctx.clip(path)
        ctx.fillStyle = down(ctx, y - 10, 948, [clear(p.mist, 0), clear(p.mist, 0.74)])
        ctx.fillRect(0, y - 40, w, 260)
        ctx.restore()
      }),
    )
    hand.part('water', '水面', `M0 940H${w}V${h}H0Z`, [w / 2, h], (path, wish) => {
      ctx.fillStyle = wish.tint ?? down(ctx, 940, 1420, p.water)
      ctx.fill(path)
      const next = random(5)
      ctx.lineCap = 'round'
      for (let i = 0; i < 52; i++) {
        const t = i / 52,
          y = 952 + t * t * 330,
          span = 150 * (1 - t * 0.2)
        ctx.strokeStyle = clear(sun ? '#ff9a5c' : p.moon, 0.8 - t * 0.6)
        ctx.lineWidth = 2.6 + t * 6
        const x = 388 + (next() - 0.5) * span * 1.2
        ctx.beginPath()
        ctx.moveTo(x - span * next(), y)
        ctx.lineTo(x + span * next(), y)
        ctx.stroke()
      }
      for (let i = 0; i < 3; i++) {
        const y = 962 + i * 64,
          g = ctx.createLinearGradient(0, y - 36, 0, y + 36)
        g.addColorStop(0, clear(p.mist, 0))
        g.addColorStop(0.5, clear(p.mist, 0.46 - i * 0.12))
        g.addColorStop(1, clear(p.mist, 0))
        ctx.fillStyle = g
        ctx.fillRect(0, y - 36, w, 72)
      }
    })
    hand.part('boat', '小船', 'M560 1056L640 1010L690 960L752 1010L860 1056L800 1106H620Z', [710, 1086], (_, wish) => {
      const color = wish.tint ?? p.boat
      glow(ctx, 762, 1036, 130, p.lamp, 0.75)
      ctx.fillStyle = color
      ctx.fill(new Path2D('M556 1056C620 1078 800 1078 866 1050C846 1092 800 1106 712 1106C630 1106 580 1094 556 1056Z'))
      ctx.fill(new Path2D('M650 1064C652 1012 676 996 704 996C734 996 752 1014 752 1064Z'))
      ctx.fillStyle = p.lamp
      ctx.fill(new Path2D(circle(764, 1036, 9)))
      ctx.strokeStyle = color
      ctx.lineWidth = 3
      ctx.stroke(new Path2D('M746 1010L764 1026'))
      ctx.fillStyle = color
      ctx.fill(new Path2D(`${circle(610, 1012, 12)}M596 1066C596 1036 600 1024 611 1024C624 1024 630 1040 630 1068Z`))
      ctx.lineWidth = 4
      ctx.stroke(new Path2D('M586 1000L560 1118'))
      ctx.strokeStyle = clear(p.lamp, 0.55)
      ctx.lineWidth = 4
      for (let i = 0; i < 6; i++) ctx.stroke(new Path2D(`M${752 - i * 3} ${1116 + i * 13}H${780 + i * 3}`))
    })
    hand.part('reeds', '芦苇', 'M640 1330C700 1160 800 1020 900 900C960 760 1040 660 1200 560V1340Z', [1100, 1330], (_, wish) => {
      const plume = wish.tint ? [wish.tint, mix(wish.tint, '#ffffff', 0.4), mix(wish.tint, '#000000', 0.15)] : p.plume
      ;[
        [1210, 760, -40, 9],
        [1168, 640, -86, 8],
        [1120, 700, -60, 9],
        [1080, 520, -120, 8],
        [1030, 600, -96, 8],
        [985, 430, -130, 7],
        [930, 470, -90, 7],
        [1190, 480, -170, 8],
        [1010, 300, -44, 6],
        [1140, 380, -190, 7],
        [930, 270, -40, 6],
        [1060, 330, -70, 6],
      ].forEach(([x, height, lean, thick], i) => reed(ctx, x, 1330 + (i % 3) * 8, height, lean, p.reed, plume, i + 3, thick))
    })
    hand.part('bank', '岸边', ridge(w, h, { y: 1238, swell: 30, wave: 360, rough: 7, seed: 12 }), [w / 2, h], (path, wish) => {
      ctx.fillStyle = wish.tint ?? p.bank
      ctx.fill(path)
    })
    if (!state.only) weather(ctx, w, h, state)
    words(ctx, hand, {
      title: '白露',
      place: '二〇二七 · 九月八日',
      term: '15 / 24',
      lines: ['鸿雁来', '玄鸟归', '群鸟养羞'],
      ink: p.ink,
      soft: p.soft,
    })
    if (!state.only) grain(ctx, w, h, 0.13)
    return hand.regions
  },
}
