import { appWords } from './scenes/app.js'
import { surface } from './scenes/retouch.js'

// What the AI frames are filled with, standing in for the models that would do it: a page, four slides, a few
// seconds of film, each drawn from the sample scenes; and what is written in them, which may be changed.
const serif = '"Songti SC", "Noto Serif SC", serif',
  sans = '-apple-system, "PingFang SC", sans-serif'
const themes = Object.freeze({
  lichun: {
    name: '立春',
    date: '二月四日',
    lines: ['东风解冻', '蛰虫始振', '鱼陟负冰'],
    notes: ['冰面先从岸边化开', '土里的虫动了动', '鱼浮上来，背着薄冰'],
    ground: '#174a3b',
    ink: '#f8efdb',
    accent: '#e4572e',
    drift: '#f4a9b8',
    top: 150,
  },
  dashu: {
    name: '大暑',
    date: '七月廿三',
    lines: ['腐草为萤', '土润溽暑', '大雨时行'],
    notes: ['草丛里亮起萤火', '地里又湿又热', '午后总有一场大雨'],
    ground: '#062c33',
    ink: '#fbecd0',
    accent: '#f0647f',
    drift: '#ffe08a',
    top: 170,
  },
  bailu: {
    name: '白露',
    date: '九月八日',
    lines: ['鸿雁来', '玄鸟归', '群鸟养羞'],
    notes: ['大雁排着队往南', '燕子回家去了', '鸟儿开始存粮'],
    ground: '#1f1b36',
    ink: '#fbf1dc',
    accent: '#e9a86b',
    drift: '#fff2d2',
    top: 150,
  },
  daxue: {
    name: '大雪',
    date: '十二月七日',
    lines: ['鹖鴠不鸣', '虎始交', '荔挺出'],
    notes: ['连寒号鸟也不叫了', '山里的虎有了动静', '兰草顶着雪冒头'],
    ground: '#22384c',
    ink: '#f6f3ea',
    accent: '#d8432f',
    drift: '#ffffff',
    top: 210,
  },
})
const seasons = [
  ['daxue', /大雪|冬|雪|圣诞|年终/],
  ['lichun', /立春|春|桃|柳|植树/],
  ['dashu', /大暑|夏|荷|暑/],
  ['bailu', /白露|秋|月|中秋/],
]
export const seasonOf = text => seasons.find(([, words]) => words.test(text))?.[0] ?? null
const bare = { parts: Object.fromEntries(['title', 'lines', 'term', 'place'].map(id => [id, { hidden: true }])) }
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text)

export function createMakers({ pictures }) {
  const image = async src => {
    const one = new Image()
    one.src = src
    await one.decode()
    return one
  }
  const scene = async (id, wish = bare) => image((await pictures.make(id, wish)).src)
  const out = (canvas, name) => ({ src: canvas.toDataURL('image/jpeg', 0.92), name, w: canvas.width, h: canvas.height, mimeType: 'image/jpeg' })
  const spaced = (ctx, text, x, y, gap) => {
    for (const letter of text) {
      ctx.fillText(letter, x, y)
      x += ctx.measureText(letter).width + gap
    }
    return x
  }

  // Four slides, 16 to 9: the title, the set, one looked at closely, the last word. Drawn at twice their size, to be
  // sharp over a whole screen.
  async function slides(asked, { words = {} } = {}) {
    const id = seasonOf(asked),
      one = themes[id ?? 'lichun'],
      W = 1536,
      H = 864,
      fine = 2,
      pages = []
    const say = { title: id ? one.name : '二十四节气', small: cut(asked, 20), set: '四张一套', end: '一年四帖，慢慢做', ...words }
    const page = name => {
      const canvas = surface(W * fine, H * fine),
        ctx = canvas.getContext('2d')
      ctx.scale(fine, fine)
      ctx.textBaseline = 'alphabetic'
      pages.push([canvas, name])
      return ctx
    }
    const picture = await scene(id ?? 'lichun'),
      { length } = say.title

    const cover = page('封面'),
      half = Math.ceil(length / 2),
      rows = length < 4 ? [say.title] : [say.title.slice(0, half), say.title.slice(half)],
      size = length < 3 ? 176 : length < 4 ? 150 : 104
    cover.fillStyle = one.ground
    cover.fillRect(0, 0, W, H)
    cover.drawImage(picture, 0, one.top, 1200, (1200 * H) / 900, 636, 0, 900, H)
    cover.fillStyle = one.ink
    cover.font = `900 ${size}px ${serif}`
    rows.forEach((row, i) => spaced(cover, row, rows.length > 1 ? 92 : 88, rows.length > 1 ? 372 + i * 132 : 470, 3))
    cover.fillStyle = one.accent
    cover.beginPath()
    cover.arc(112, 132, 20, 0, 7)
    cover.fill()
    cover.fillStyle = one.ink
    cover.font = `500 26px ${sans}`
    cover.globalAlpha = 0.82
    cover.fillText(id ? `二〇二七 · ${one.date}` : '一年里的四张画', 96, 610)
    cover.globalAlpha = 0.6
    cover.font = `400 22px ${sans}`
    cover.fillText(say.small, 96, 764)

    const four = page('四张一套')
    four.fillStyle = '#f5f0e5'
    four.fillRect(0, 0, W, H)
    four.fillStyle = '#20302b'
    four.font = `900 68px ${serif}`
    spaced(four, say.set, 118, 164, 3)
    four.font = `400 25px ${sans}`
    four.fillStyle = '#6b746d'
    four.textAlign = 'right'
    four.fillText('版式不变，换景、换色、换字', W - 120, 156)
    four.textAlign = 'left'
    for (const [i, key] of Object.keys(themes).entries()) {
      const x = 120 + i * 336
      four.drawImage(await scene(key, {}), x, 246, 288, 384)
      four.fillStyle = '#20302b'
      four.font = `700 34px ${serif}`
      four.fillText(themes[key].name, x, 696)
      four.fillStyle = '#6b746d'
      four.font = `400 21px ${sans}`
      four.fillText(themes[key].date, x, 734)
    }

    const near = page('三候')
    near.fillStyle = '#f5f0e5'
    near.fillRect(0, 0, W, H)
    near.drawImage(picture, 60, one.top, 1080, (1080 * H) / 620, 0, 0, 620, H)
    one.lines.forEach((line, i) => {
      const y = 262 + i * 190
      near.fillStyle = one.accent
      near.font = `600 22px ${sans}`
      near.fillText(['初候', '二候', '三候'][i], 736, y - 6)
      near.fillStyle = '#20302b'
      near.font = `900 62px ${serif}`
      spaced(near, line, 826, y, 6)
      near.fillStyle = '#6b746d'
      near.font = `400 24px ${sans}`
      near.fillText(one.notes[i], 830, y + 46)
      if (i < 2) {
        near.fillStyle = '#20302b1f'
        near.fillRect(736, y + 92, 680, 1.5)
      }
    })

    const last = page('结尾')
    last.fillStyle = one.ground
    last.fillRect(0, 0, W, H)
    last.fillStyle = one.accent
    last.beginPath()
    last.arc(W / 2, 330, 74, 0, 7)
    last.fill()
    last.textAlign = 'center'
    last.fillStyle = one.ink
    last.font = `900 64px ${serif}`
    last.fillText(say.end, W / 2, 548)
    last.globalAlpha = 0.62
    last.font = `400 24px ${sans}`
    last.fillText('谢谢', W / 2, 610)
    return {
      pages: pages.map(([canvas, name]) => out(canvas, `${say.title} · ${name}`)),
      words: [
        ['title', '封面标题', say.title, 10],
        ['small', '封面小字', say.small, 20],
        ['set', '第二页标题', say.set, 8],
        ['end', '最后一句', say.end, 14],
      ],
    }
  }

  // A few seconds of film: the scene comes nearer, something drifts down across it, its name appears.
  async function film(asked, { words = {}, seconds = 4, onProgress, signal } = {}) {
    const id = seasonOf(asked) ?? 'lichun',
      one = themes[id],
      picture = await scene(id),
      W = 1280,
      H = 720,
      canvas = surface(W, H),
      ctx = canvas.getContext('2d')
    const say = { title: one.name, line: one.lines.join(' · '), ...words },
      about = {
        words: [
          ['title', '片名', say.title, 8],
          ['line', '小字', say.line, 24],
        ],
      }
    let seed = 41
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const flakes = Array.from({ length: 46 }, () => ({ x: next(), y: next(), r: 2 + next() * 6, speed: 0.05 + next() * 0.11, sway: next() * 6 }))
    ctx.font = `900 118px ${serif}`
    const titleWide = [...say.title].reduce((sum, letter) => sum + ctx.measureText(letter).width + 4, 0)
    ctx.font = `500 27px ${sans}`
    const beside = 70 + titleWide + 30 + ctx.measureText(say.line).width < W - 60
    const draw = t => {
      const ease = t * t * (3 - 2 * t),
        w = 1200 - ease * 150,
        h = (w * H) / W
      ctx.globalAlpha = 1
      ctx.drawImage(picture, (1200 - w) / 2 + ease * 34, one.top + ease * 66, w, h, 0, 0, W, H)
      for (const flake of flakes) {
        const y = ((flake.y + t * flake.speed * 6) % 1.08) - 0.04,
          x = flake.x + Math.sin(flake.sway + t * 5) * 0.018 + t * 0.03
        ctx.globalAlpha = 0.85
        ctx.fillStyle = one.drift
        ctx.beginPath()
        ctx.ellipse((x * W) % W, y * H, flake.r, flake.r * (id === 'lichun' ? 0.62 : 1), flake.sway + t * 4, 0, 7)
        ctx.fill()
      }
      const shown = Math.max(0, Math.min(1, (t - 0.3) / 0.22)),
        rise = (1 - shown) * 16,
        shade = ctx.createLinearGradient(0, H * 0.5, 0, H)
      shade.addColorStop(0, `${one.ground}00`)
      shade.addColorStop(1, `${one.ground}e6`)
      ctx.globalAlpha = shown
      ctx.fillStyle = shade
      ctx.fillRect(0, H * 0.5, W, H * 0.5)
      ctx.fillStyle = one.ink
      ctx.font = `900 118px ${serif}`
      ctx.textBaseline = 'alphabetic'
      spaced(ctx, say.title, 70, H - 74 + rise, 4)
      ctx.globalAlpha = shown * 0.84
      ctx.font = `500 27px ${sans}`
      ctx.fillText(say.line, beside ? 70 + titleWide + 26 : 76, beside ? H - 80 + rise : H - 200 + rise)
      ctx.globalAlpha = 1
    }
    draw(1)
    const still = out(canvas, `${say.title} · 影片`)
    draw(0)
    const kinds = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'],
      kind = kinds.find(one => window.MediaRecorder?.isTypeSupported(one))
    if (!kind) return { ...about, still, file: null }
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: kind, videoBitsPerSecond: 6e6 }),
      pieces = [],
      done = new Promise(resolve => {
        recorder.onstop = resolve
      })
    recorder.ondataavailable = event => pieces.push(event.data)
    recorder.start()
    const began = performance.now()
    try {
      for (let t = 0; t < 1; ) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        signal?.throwIfAborted()
        t = Math.min(1, (performance.now() - began) / (seconds * 1000))
        draw(t)
        onProgress?.(t)
      }
    } finally {
      recorder.stop()
    }
    await done
    const blob = new Blob(pieces, { type: kind.split(';')[0] })
    const src = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    return { ...about, still, file: { src, name: `${say.title} · 影片`, w: W, h: H, mimeType: blob.type } }
  }

  async function page(asked, { words = {} } = {}) {
    const say = { ...appWords, ...words },
      picture = await pictures.make('app', { words }, '节气历 · 网页')
    return {
      picture,
      words: [
        ['heading', '大标题', say.heading, 4],
        ['sub', '小标题', say.sub, 12],
        ['button', '右上按钮', say.button, 4],
        ['today', '卡片标题', say.today, 4],
        ['line', '卡片小字', say.line, 8],
      ],
    }
  }
  function picture(asked) {
    const id = seasonOf(asked) ?? (/照片|山|森林/.test(asked) ? 'photo' : 'bailu')
    return pictures.make(id, {
      ...(/夜/.test(asked) && { time: 'night' }),
      ...(/暖/.test(asked) && { tone: 1 }),
      ...(/雪/.test(asked) && id !== 'daxue' && { weather: 'snow' }),
    })
  }
  return { image: picture, page, film, slides }
}
