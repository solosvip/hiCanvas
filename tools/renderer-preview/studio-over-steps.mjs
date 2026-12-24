import assert from 'node:assert/strict'
import { hands } from './studio-hands.mjs'

// What the studio interface puts over the board (#949), for ./studio-check.mjs: the hints over an empty board or one
// dragged out of view, and the slide show.

// An empty board, one dragged out of view, and a frame too big for the window.
const hintsPart = async it => {
  const { there, click, key, shapes } = hands(it)
  const hint = id => `[data-testid="hint.${id}"]`, count = n => it.until(shapes, all => all.length === n, `画板上 ${n} 个`)
  const picture = async name => {
    await it.until(() => it.run('document.getAnimations().filter(a => a.playState === "running").length'), n => n === 0, '动画放完')
    await it.picture(name)
  }
  const wheel = (deltaX, deltaY) => it.page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX, deltaY })
  const box = selector => it.run(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.left, r.top] })()`)
  const at = (x, y) => found => Math.abs(found[0] - x) < 2 && Math.abs(found[1] - y) < 2
  await it.load()
  await there(hint('empty'), 0)

  // A frame drawn, then dragged so that its top is above the window: its name stays under the bar, at its left side.
  key('f')
  it.press([700, 200], [[900, 450], [1100, 700]])
  await count(4)
  await there(hint('frame'), 0)
  wheel(0, -300)
  await there(hint('frame'))
  await it.until(() => box(hint('frame')), at(700, 56), '名字贴在顶上')
  wheel(200, 0)
  await it.until(() => box(hint('frame')), at(900, 56), '名字跟着画框走')
  await picture('hint-frame')
  key('Escape')
  await click(hint('frame'))
  key('Backspace')
  await count(3)
  await there(hint('frame'), 0)

  wheel(-3000, 0)
  await there(hint('away'))
  await picture('hint-away')
  await click(`${hint('away')} button`)
  await there(hint('away'), 0)

  key('a', ['meta'])
  key('Backspace')
  await count(0)
  await there(hint('empty'))
  await picture('hint-empty')
  let choosers = 0
  it.playwright.on('filechooser', () => { choosers++ })
  await click(hint('picture'))
  await it.until(() => choosers, n => n === 1, '放图片叫出选文件')
  await click(hint('library'))
  await there('.ui-dialog')
  key('Escape')
  await there('.ui-dialog', 0)
  it.undo()
  await count(3)
  await there(hint('empty'), 0)
}

// A slide set shown: turned by key, press and the list of its pages; its bar gone while the pointer rests; Esc closes the
// list, then the show, and the board has the keys again.
const showPart = async (it, report) => {
  const { there, click, key, move, shapes, attribute } = hands(it)
  const count = said => it.until(() => it.run(`document.querySelector('[data-testid="show.count"]')?.textContent`), text => text === said, `第几页：${said}`)
  const page = (id, x, colour) => ({ type: 'create_shape', id: `shape:${id}`, parentId: 'shape:deck', shapeType: 'embed', x, y: 20,
    props: { w: 320, h: 180, url: `data:text/html,<body style="background:${colour};font:600 40px sans-serif">${id}` }, meta: { cowartHtmlDraft: true } })
  await it.load()
  await it.elsewhere([
    { type: 'create_shape', id: 'shape:deck', shapeType: 'frame', x: 100, y: 420, props: { w: 1060, h: 220 }, meta: { cowartAiSlides: true } },
    page('one', 20, 'lightblue'), page('two', 360, 'moccasin'), page('three', 700, 'lightgreen'),
  ])
  await there('[data-shape-id="shape:three"]')
  await it.settle()
  it.press([101, 600])
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === 'shape:deck', '选中幻灯片')
  await click('[data-testid="tool.cowart-slides-present"]')
  await there('.st-show')
  await count('1 / 3')
  await there('.st-show-page[data-on] iframe')
  // The first page fills the window's width, in the middle; the bar stands at the foot, in the middle.
  const box = selector => it.run(`(() => {
    const r = document.querySelector('${selector}').getBoundingClientRect()
    return [r.left, r.top, r.right, r.bottom]
  })()`)
  const [wide, tall] = await it.run('[innerWidth, innerHeight]')
  await it.steady(() => box('.st-show-page[data-on] .st-show-canvas'), '第一页停稳')
  const first = await box('.st-show-page[data-on] .st-show-canvas'), bar = await box('.st-show-bar')
  report.show = { first, bar, wide, tall }
  assert.ok(Math.abs(first[0] + first[2] - wide) <= 1 && Math.abs(first[1] + first[3] - tall) <= 1, `页在正中 ${first}`)
  assert.ok(Math.abs(bar[0] + bar[2] - wide) <= 1, `钮在正中 ${bar}`)
  await it.picture('show')

  key('Right')
  await count('2 / 3')
  // Beside the page, where nothing of its own takes the press.
  it.press([600, 20])
  await count('3 / 3')
  assert.equal(await attribute('.st-show-bar button[aria-label^="下一"]', 'disabled'), '', '最后一页，下一页按不动')
  key('Left')
  await count('2 / 3')
  await click('[data-testid="show.count"]')
  await there('.st-show-thumb', 3)
  await there('.st-show-thumb iframe', 3)
  await it.steady(() => box('.st-show-all'), '各页停稳')
  await it.picture('show-pages')
  key('Escape')
  await there('.st-show-all', 0)
  await click('[data-testid="show.count"]')
  await click('.st-show-thumb:nth-child(1)')
  await there('.st-show-all', 0)
  await count('1 / 3')

  // The pointer rests away from the bar.
  await it.run('document.activeElement.blur()')
  move([600, 30])
  await there('.st-show[data-still]')
  await it.until(() => it.run(`getComputedStyle(document.querySelector('.st-show-bar')).opacity`), value => value === '0', '钮收起')
  move([600, 34])
  await there('.st-show:not([data-still])')

  // Nothing of it reached the board; closed, the board hears the keys again.
  const before = (await shapes()).length
  key('Escape')
  await there('.st-show', 0)
  await there('[data-testid="studio.bar"]')
  key('Backspace')
  await it.until(shapes, all => all.length === before - 4, '键盘回到画板：删掉这套幻灯片')
}

export const studioOverParts = Object.freeze({ hints: { steps: hintsPart }, show: { steps: showPart } })
