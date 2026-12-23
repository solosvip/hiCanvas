import { box, circle } from './brush.js'
import { painter, weather } from './poster.js'

// A picture that is a screenshot: the 节气历 app's month view.
const size = { w: 1600, h: 1000 },
  sans = '-apple-system, "PingFang SC", sans-serif',
  serif = '"Songti SC", serif'
const c = {
  back: '#f4f2ec',
  side: '#e9e6dc',
  card: '#ffffff',
  line: '#e3dfd3',
  ink: '#23211c',
  soft: '#77725f',
  faint: '#a9a493',
  green: '#1d5b49',
  greenSoft: '#dfeae2',
  red: '#c8452c',
}
const dark = {
  back: '#1a1c1b',
  side: '#141615',
  card: '#232625',
  line: '#323633',
  ink: '#f1efe7',
  soft: '#a7a696',
  faint: '#6f7068',
  green: '#7dc3a5',
  greenSoft: '#24382f',
  red: '#ec7a5f',
}
const terms = ['立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满']

// What may be written otherwise.
export const appWords = Object.freeze({ heading: '二月', sub: '立春 · 雨水', button: '添加提醒', today: '立春', line: '东风解冻' })
export const app = {
  id: 'app',
  name: '节气历 · 界面',
  ...size,
  season: '界面',
  exact: true,
  paint(ctx, state) {
    const { w, h } = size,
      p = state.time === 'night' ? dark : c,
      hand = painter(ctx, state),
      say = { ...appWords, ...state.words }
    const text = (string, x, y, font, color, align = 'left') => {
      ctx.font = font
      ctx.fillStyle = color
      ctx.textAlign = align
      ctx.fillText(string, x, y)
      ctx.textAlign = 'left'
    }
    ctx.textBaseline = 'middle'
    if (!state.only && !state.cutout) {
      ctx.fillStyle = p.back
      ctx.fillRect(0, 0, w, h)
    }
    hand.part('side', '侧栏', box(0, 0, 296, h), [0, 0], (path, wish) => {
      ctx.fillStyle = wish.tint ?? p.side
      ctx.fill(path)
      ctx.fillStyle = p.line
      ctx.fillRect(295, 0, 1, h)
      ;['#ff5f57', '#febc2e', '#28c840'].forEach((color, i) => {
        ctx.fillStyle = color
        ctx.fill(new Path2D(circle(34 + i * 24, 32, 7)))
      })
      text('二〇二七', 28, 92, `600 15px ${sans}`, p.soft)
      terms.forEach((term, i) => {
        if (!i) {
          ctx.fillStyle = p.greenSoft
          ctx.fill(new Path2D(box(16, 116, 264, 48, 10)))
        }
        text(term, 32, 140 + i * 56, `${i ? 500 : 700} 19px ${sans}`, i ? p.ink : p.green)
        text(
          ['2 月 4 日', '2 月 19 日', '3 月 6 日', '3 月 21 日', '4 月 5 日', '4 月 20 日', '5 月 6 日', '5 月 21 日'][i],
          264,
          140 + i * 56,
          `400 15px ${sans}`,
          i ? p.faint : p.green,
          'right',
        )
      })
    })
    const wide = (string, font) => {
      ctx.font = font
      return ctx.measureText(string).width
    }
    const large = `700 44px ${serif}`,
      small = `500 19px ${sans}`,
      after = 368 + wide(say.heading, large)
    hand.part(
      'heading',
      '标题',
      box(324, 36, after + wide(say.sub, small) - 324 + 16, 68, 12),
      [336, 70],
      (_, wish) => {
        text(say.heading, 340, 70, large, wish.tint ?? p.ink)
        text(say.sub, after, 76, small, p.soft)
      },
      { words: true },
    )
    hand.part('button', '添加提醒按钮', box(1412, 44, 148, 48, 12), [1486, 68], (path, wish) => {
      ctx.fillStyle = wish.tint ?? p.green
      ctx.fill(path)
      text(say.button, 1486, 69, `600 17px ${sans}`, state.time === 'night' && !wish.tint ? '#10261e' : '#ffffff', 'center')
    })
    hand.part('segment', '月／年切换', box(1262, 44, 134, 48, 12), [1330, 68], path => {
      ctx.fillStyle = p.side
      ctx.fill(path)
      ctx.fillStyle = p.card
      ctx.fill(new Path2D(box(1267, 49, 62, 38, 8)))
      text('月', 1298, 69, `600 17px ${sans}`, p.ink, 'center')
      text('年', 1362, 69, `500 17px ${sans}`, p.soft, 'center')
    })
    hand.part('calendar', '月历', box(336, 128, 820, 832, 18), [746, 540], (path, wish) => {
      ctx.fillStyle = wish.tint ?? p.card
      ctx.fill(path)
      ctx.strokeStyle = p.line
      ctx.lineWidth = 1
      ctx.stroke(path)
      ;['一', '二', '三', '四', '五', '六', '日'].forEach((day, i) => text(day, 394 + i * 117, 164, `500 16px ${sans}`, p.faint, 'center'))
      const lunar = [
        '廿五',
        '廿六',
        '廿七',
        '立春',
        '除夕',
        '春节',
        '初二',
        '初三',
        '初四',
        '初五',
        '初六',
        '初七',
        '初八',
        '初九',
        '初十',
        '十一',
        '十二',
        '十三',
        '雨水',
        '元宵',
        '十六',
        '十七',
        '十八',
        '十九',
        '二十',
        '廿一',
        '廿二',
        '廿三',
      ]
      for (let day = 1; day <= 28; day++) {
        const col = (day - 1) % 7,
          row = Math.floor((day - 1) / 7),
          x = 394 + col * 117,
          y = 236 + row * 186,
          term = [4, 19].includes(day)
        ctx.fillStyle = p.line
        if (row) ctx.fillRect(352, y - 46, 788, 1)
        if (day === 4) {
          ctx.fillStyle = p.green
          ctx.fill(new Path2D(circle(x, y - 4, 25)))
        }
        text(String(day), x, y - 3, `600 24px ${sans}`, day === 4 ? p.card : col > 4 ? p.soft : p.ink, 'center')
        text(lunar[day - 1], x, y + 40, `${term ? 600 : 400} 15px ${sans}`, term ? p.green : p.faint, 'center')
        if ([5, 6, 14, 23].includes(day)) {
          ctx.fillStyle = day === 14 ? p.red : p.greenSoft
          ctx.fill(new Path2D(box(x - 46, y + 66, 92, 26, 7)))
          text({ 5: '年夜饭', 6: '拜年', 14: '看梅花', 23: '种花' }[day], x, y + 80, `500 14px ${sans}`, day === 14 ? p.card : p.green, 'center')
        }
      }
    })
    hand.part('today', '今日卡片', box(1180, 128, 380, 470, 18), [1370, 360], (path, wish) => {
      const g = ctx.createLinearGradient(0, 128, 0, 598)
      g.addColorStop(0, wish.tint ?? '#cfe3d6')
      g.addColorStop(1, '#f6e7c8')
      ctx.fillStyle = g
      ctx.fill(path)
      ctx.save()
      ctx.clip(path)
      ctx.fillStyle = '#e4532b'
      ctx.fill(new Path2D(circle(1452, 250, 44)))
      for (const [y, color] of [
        [424, '#9cc3ac'],
        [470, '#6aa088'],
        [520, '#1d5b49'],
      ]) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(1180, 598)
        for (let x = 1180; x <= 1560; x += 6) ctx.lineTo(x, y - Math.sin((x + y * 3) / 64) * 22 - Math.sin((x - y) / 27) * 7)
        ctx.lineTo(1560, 598)
        ctx.fill()
      }
      ctx.restore()
      text(say.today, 1208, 188, `900 58px ${serif}`, '#1d3a30')
      text(say.line, 1210, 246, `500 19px ${serif}`, '#2c6052')
      text('今天 09:42 交节', 1208, 566, `500 17px ${sans}`, '#f4f2ec')
    })
    hand.part('list', '接下来', box(1180, 622, 380, 338, 18), [1370, 790], (path, wish) => {
      ctx.fillStyle = wish.tint ?? p.card
      ctx.fill(path)
      ctx.strokeStyle = p.line
      ctx.stroke(path)
      text('接下来', 1208, 660, `600 18px ${sans}`, p.ink)
      ;[
        ['除夕', '2 月 5 日 · 周五'],
        ['春节', '2 月 6 日 · 周六'],
        ['雨水', '2 月 19 日 · 周五'],
        ['元宵', '2 月 20 日 · 周六'],
      ].forEach(([a, b], i) => {
        const y = 710 + i * 60
        ctx.fillStyle = p.line
        if (i) ctx.fillRect(1208, y - 30, 324, 1)
        ctx.fillStyle = i < 2 ? p.red : p.green
        ctx.fill(new Path2D(circle(1216, y, 5)))
        text(a, 1236, y, `500 18px ${sans}`, p.ink)
        text(b, 1532, y, `400 15px ${sans}`, p.faint, 'right')
      })
    })
    if (!state.only) weather(ctx, w, h, state)
    return hand.regions
  },
}
