import { box, circle, clear, down, ellipse, glow, grain, mix, noise, poly, random, ridge, stipple } from './brush.js'
import { painter, posterSize, weather, words } from './poster.js'

const light = {
  day: {
    sky: ['#7f97a8', '#a9bcc6', '#d6dfe0', '#f1ebe1'],
    moon: '#fffaf0',
    halo: '#fff6e4',
    peaks: ['#b9c9d1', '#93a9b6', '#6c8799'],
    snow: ['#eef3f4', '#e2eaee', '#d3dfe6'],
    shade: '#3e5a70',
    pine: ['#2d4a4c', '#1f3a3f', '#17303a'],
    cap: '#f7fafb',
    house: '#3a2f33',
    roof: '#fbfdfd',
    lamp: '#ffb14a',
    red: '#d8432f',
    ground: ['#f7f9f9', '#dfe8ed'],
    ink: '#23384a',
    soft: '#f4f8f9',
    flake: '#ffffff',
  },
  night: {
    sky: ['#0a1526', '#14263e', '#294260', '#48637f'],
    moon: '#fff6df',
    halo: '#cfe2ff',
    peaks: ['#3b536e', '#2c435e', '#20354e'],
    snow: ['#8fa6bd', '#7791ab', '#5e7a96'],
    shade: '#0c1b2f',
    pine: ['#13263a', '#0d1d2f', '#091625'],
    cap: '#a9bfd2',
    house: '#171620',
    roof: '#a9bfd2',
    lamp: '#ffc46a',
    red: '#e2543c',
    ground: ['#86a0ba', '#3a5573'],
    ink: '#f3f7fc',
    soft: '#cfdcea',
    flake: '#eef5ff',
  },
}

function pine(ctx, x, base, s, colors, cap, seed) {
  const next = random(seed)
  ctx.fillStyle = mix(colors[2], '#000000', 0.2)
  ctx.fillRect(x - 5 * s, base - 30 * s, 10 * s, 34 * s)
  for (let i = 0; i < 6; i++) {
    const y = base - 22 * s - i * 44 * s,
      half = (88 - i * 13.4) * s,
      tall = 84 * s,
      left = [],
      right = []
    for (let k = 0; k <= 6; k++) {
      const t = k / 6
      left.push([x - half * (1 - t) - (k % 2 ? 0 : 7 * s), y - tall * t * t * 0.1 - tall * t])
      right.push([x + half * (1 - t) + (k % 2 ? 0 : 7 * s), y - tall * t * t * 0.1 - tall * t])
    }
    ctx.fillStyle = colors[i % 2]
    ctx.fill(new Path2D(poly([...left, ...right.reverse()])))
    ctx.fillStyle = cap
    const lean = (next() - 0.5) * 12 * s
    ctx.fill(
      new Path2D(
        [
          `M${x - half * 0.94} ${y - 3 * s}`,
          `C${x - half * 0.62} ${y - 38 * s} ${x - half * 0.24 + lean} ${y - tall * 0.74} ${x} ${y - tall * 0.96}`,
          `C${x + half * 0.1} ${y - tall * 0.7} ${x + half * 0.06} ${y - 34 * s} ${x + half * 0.34} ${y - 15 * s}`,
          `C${x} ${y - 25 * s} ${x - half * 0.5} ${y - 19 * s} ${x - half * 0.94} ${y - 3 * s}Z`,
        ].join(''),
      ),
    )
  }
}

// A snow-capped range: its lit side near white, its rock showing through on the other.
function peaks(ctx, path, y, color, snow, shade, seed) {
  ctx.fillStyle = color
  ctx.fill(path)
  ctx.save()
  ctx.clip(path)
  const rough = noise(seed + 7),
    next = random(seed)
  for (let i = 0; i < 1500; i++) {
    const x = next() * 1240 - 20,
      top = y - 260 + next() * 340,
      l = 20 + next() * 84,
      lean = rough(x / 90, 3)
    ctx.strokeStyle = clear(lean > -0.1 ? snow : shade, lean > -0.1 ? 0.5 : 0.13)
    ctx.lineWidth = 2 + next() * 8
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x + (lean > -0.1 ? -l * 0.5 : l * 0.5), top + l)
    ctx.stroke()
  }
  ctx.restore()
}

export const daxue = {
  id: 'daxue',
  name: '大雪',
  ...posterSize,
  title: '大雪',
  season: '冬',
  paint(ctx, state) {
    const { w, h } = posterSize,
      p = light[state.time === 'night' ? 'night' : 'day'],
      hand = painter(ctx, state)
    hand.part('sky', '天空', `M0 0H${w}V${h}H0Z`, [w / 2, 0], (path, wish) => {
      ctx.fillStyle = down(ctx, 0, 940, wish.tint ? [wish.tint, mix(wish.tint, '#ffffff', 0.35), mix(wish.tint, '#ffffff', 0.65), p.sky[3]] : p.sky)
      ctx.fill(path)
    })
    const sun = hand.of('sun').swap === 'sun'
    hand.part('sun', sun ? '太阳' : '月亮', circle(330, 356, 116), [330, 356], (path, wish) => {
      glow(ctx, 330, 356, 460, sun ? '#ffb37a' : p.halo, 0.66)
      ctx.fillStyle = wish.tint ?? (sun ? '#e9603a' : p.moon)
      ctx.fill(path)
      stipple(ctx, path, [214, 240, 232, 232], {
        color: sun ? '#7d1f0b' : '#b9c3c9',
        count: 4600,
        alpha: 0.34,
        size: 2,
        seed: 3,
        where: (x, y) => Math.max(0, x * 0.6 + y * 0.8 - 0.6),
      })
    })
    ;[
      [720, 190, 300, 26, 41],
      [830, 150, 250, 22, 8],
      [936, 96, 230, 14, 59],
    ].forEach(([y, swell, wave, rough, seed], i) => {
      const d = ridge(w, h, { y, swell, wave, rough, seed, step: 9 })
      hand.part(`hill${i}`, ['雪峰', '中山', '近山'][i], d, [w / 2, y + 240], (path, wish) => {
        peaks(ctx, path, y, wish.tint ?? p.peaks[i], p.snow[i], p.shade, seed)
        ctx.save()
        ctx.clip(path)
        ctx.fillStyle = down(ctx, y - 20, y + 250, [clear(p.sky[3], 0), clear(p.sky[3], 0.8)])
        ctx.fillRect(0, y - 60, w, 700)
        ctx.restore()
      })
    })
    hand.part(
      'forest',
      '松林',
      'M0 1130L0 800L90 720L190 860L260 960L330 1130ZM900 1150L960 900L1050 700L1130 820L1200 760V1170Z',
      [600, 1140],
      (_, wish) => {
        const c = wish.tint ? [wish.tint, mix(wish.tint, '#000000', 0.2), mix(wish.tint, '#000000', 0.35)] : p.pine
        ;[
          [34, 1100, 1.16, 1],
          [128, 1118, 1.36, 2],
          [228, 1124, 0.92, 3],
          [306, 1130, 0.66, 4],
          [930, 1132, 0.74, 5],
          [1010, 1138, 1.06, 6],
          [1100, 1150, 1.5, 7],
          [1184, 1150, 1.18, 8],
        ].forEach(([x, base, s, seed]) => pine(ctx, x, base, s, c, p.cap, seed))
      },
    )
    hand.part('snowfield', '雪地', ridge(w, h, { y: 1096, swell: 30, wave: 420, rough: 0, seed: 15, step: 16 }), [w / 2, h], (path, wish) => {
      ctx.fillStyle = wish.tint ?? down(ctx, 1070, 1500, p.ground)
      ctx.fill(path)
      stipple(ctx, path, [0, 1050, w, 550], {
        color: p.shade,
        count: 30000,
        alpha: 0.13,
        size: 2,
        seed: 71,
        where: (x, y) => Math.max(0, 0.5 - Math.abs(y - 0.18) * 1.5),
      })
      const next = random(33)
      ctx.fillStyle = clear(p.shade, 0.3)
      for (let i = 0; i < 17; i++) {
        const t = i / 17
        ctx.fill(new Path2D(ellipse(842 - t * 150 + Math.sin(t * 5) * 34 + (i % 2 ? 9 : -9), 1176 + t * 74 + next() * 3, 8 + t * 5, 3.4 + t * 2)))
      }
    })
    hand.part('house', '小屋', `${box(430, 1010, 214, 120)}M400 1020L538 912L676 1020Z`, [538, 1130], (_, wish) => {
      glow(ctx, 540, 1080, 220, p.lamp, 0.5)
      ctx.fillStyle = wish.tint ?? p.house
      ctx.fill(new Path2D(box(436, 1006, 204, 122)))
      ctx.fill(new Path2D(box(596, 926, 26, 66)))
      ctx.fillStyle = p.roof
      ctx.fill(new Path2D('M396 1024C440 992 500 940 538 908C576 940 640 992 680 1024C640 1016 580 1018 538 1014C496 1018 436 1016 396 1024Z'))
      ctx.fill(new Path2D(box(590, 918, 38, 13, 6)))
      ctx.fillStyle = p.lamp
      for (const [x, y, bw, bh] of [
        [460, 1044, 46, 46],
        [568, 1044, 46, 46],
      ])
        ctx.fill(new Path2D(box(x, y, bw, bh, 3)))
      ctx.strokeStyle = wish.tint ?? p.house
      ctx.lineWidth = 5
      ctx.stroke(new Path2D('M483 1044V1090M460 1067H506M591 1044V1090M568 1067H614'))
      ctx.fillStyle = mix(p.house, '#000000', 0.3)
      ctx.fill(new Path2D(box(522, 1048, 32, 80, 3)))
      const next = random(5)
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = clear(p.roof, 0.3 - i * 0.034)
        ctx.fill(new Path2D(circle(610 + i * 15 + next() * 12, 898 - i * 27, 13 + i * 7)))
      }
    })
    hand.part(
      'person',
      '撑伞的人',
      'M770 1086C780 1036 836 1012 874 1030C906 1044 922 1072 922 1100L880 1110L878 1184H816L822 1104Z',
      [848, 1184],
      (_, wish) => {
        const coat = mix(p.house, p.shade, 0.5)
        ctx.fillStyle = clear(p.shade, 0.3)
        ctx.fill(new Path2D(ellipse(852, 1184, 48, 9)))
        ctx.fillStyle = coat
        ctx.fill(new Path2D(`${circle(848, 1098, 12)}M828 1180C826 1138 832 1112 848 1112C864 1112 872 1138 870 1180Z`))
        ctx.lineWidth = 7
        ctx.lineCap = 'round'
        ctx.strokeStyle = coat
        ctx.stroke(new Path2D('M840 1178V1188M858 1178V1188'))
        ctx.lineWidth = 3.4
        ctx.stroke(new Path2D('M862 1140L850 1034'))
        const red = wish.tint ?? p.red,
          dome = new Path2D(
            [
              'M768 1090C776 1040 814 1022 846 1022C882 1022 916 1042 924 1084C908 1076 896 1076 884 1084',
              'C872 1076 858 1076 846 1086C832 1078 820 1078 808 1088C796 1082 782 1082 768 1090Z',
            ].join(''),
          )
        ctx.fillStyle = red
        ctx.fill(dome)
        ctx.save()
        ctx.clip(dome)
        ctx.strokeStyle = mix(red, '#000000', 0.24)
        ctx.lineWidth = 2.6
        for (const x of [788, 822, 866, 902]) ctx.stroke(new Path2D(`M846 1020C${(846 + x) / 2} 1030 ${x} 1050 ${x} 1092`))
        ctx.fillStyle = p.roof
        ctx.fill(new Path2D('M792 1050C808 1026 830 1020 848 1020C870 1020 886 1030 894 1042C876 1036 862 1044 846 1038C828 1032 812 1042 792 1050Z'))
        ctx.restore()
      },
    )
    const next = random(19)
    if (!state.only)
      for (let i = 0; i < 240; i++) {
        const d = next()
        ctx.fillStyle = clear(p.flake, 0.5 + d * 0.5)
        ctx.beginPath()
        ctx.arc(next() * w, next() * 1240, 1.8 + d * d * 6, 0, 7)
        ctx.fill()
      }
    if (!state.only) weather(ctx, w, h, state)
    words(ctx, hand, {
      title: '大雪',
      place: '二〇二七 · 十二月七日',
      term: '21 / 24',
      lines: ['鹖鴠不鸣', '虎始交', '荔挺出'],
      ink: p.ink,
      soft: p.soft,
    })
    if (!state.only) grain(ctx, w, h, 0.12)
    return hand.regions
  },
}
