// The parts of the studio interface's check (./studio-check.mjs) for the bar over what is chosen (#948): each thing of
// the first three kinds chosen (drawn things, words, pictures), each of its buttons pressed, and what the local service
// then keeps. The three hollow rectangles of the board are joined by things of their own (another hand's).
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { toRichText } from '@tldraw/tlschema'
import { hands, tool } from './studio-hands.mjs'
import { reloadWith } from './studio-steps.mjs'

const bar = '[data-testid="studio.bar"]'
const button = id => `[data-testid="${id}"]`
const onBoard = id => `.hicanvas-new-editor [data-shape-id="shape:${id}"]`
const shape = (id, shapeType, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props })

function walking(it) {
  const hand = hands(it)
  const saved = async id => (await it.api('/api/canvas')).snapshot.store[`shape:${id}`]
  const became = (id, read, value, what) => it.until(async () => read(await saved(id)), now => now === value, what)
  const box = selector => it.run(`(r => [r.left, r.top, r.right, r.bottom, r.width, r.height])(
    document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
  // A row of an open menu by what it says.
  const row = async words => {
    const at = await it.until(() => it.run(`(() => {
      const found = [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find(one => one.textContent.trim().startsWith(${JSON.stringify(words)}))
      if (!found) return null
      const r = found.getBoundingClientRect()
      return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]
    })()`), Boolean, `菜单里的「${words}」`)
    it.press(at)
    await it.settle()
  }
  // A choice in a menu that drops from a button of the bar, through the rows named on the way.
  const from = async (opener, ...path) => {
    await hand.click(button(opener))
    for (const step of path.slice(0, -1)) await row(step)
    await hand.click(path.at(-1))
    await hand.there('[role="menu"]', 0)
  }
  // Chosen by a press where it can be hit; the bar comes up over it.
  const choose = async (at, id) => {
    it.press(at)
    await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === `shape:${id}`, `选中 ${id}`)
    await hand.there(bar)
    await it.settle()
  }
  const nameless = () => it.run(`[...document.querySelectorAll('${bar} button, ${bar} input, ${bar} [role="slider"]')]
    .filter(one => !one.getAttribute('aria-label') && !one.textContent.trim()).length`)
  // Centred over the thing and the look's distance above it, to a pixel or two (what is drawn may reach past its box).
  const over = async (id, what) => {
    const [a, b] = [await box(bar), await box(onBoard(id))]
    assert.ok(Math.abs((a[0] + a[2]) / 2 - (b[0] + b[2]) / 2) <= 3, `${what}：工具条不在正中 ${a} ${b}`)
    assert.ok(a[3] <= b[1] - 4 && a[3] >= b[1] - 30, `${what}：工具条不在上面 ${a} ${b}`)
  }
  // The arrows go to every button that is the bar's own; a row within it is one stop of Tab.
  const reach = async () => {
    const own = await it.run(`[...document.querySelectorAll('${bar} button:not(:disabled)')]
      .filter(one => one.closest('[role="toolbar"], [role="radiogroup"]').matches('${bar}')).map(one => one.dataset.testid)`)
    await it.run(`document.querySelector('${bar} button').focus()`)
    const been = []
    while (been.length < own.length) {
      been.push(await it.run('document.activeElement.dataset.testid'))
      hand.key('Right')
      await it.settle()
    }
    assert.deepEqual(been, own, '方向键走得到条上每个钮')
    assert.equal(await it.run(`document.querySelectorAll('${bar} [role="radiogroup"] button[tabindex="0"]').length`), 1, '条里那一排 Tab 进得去')
    await it.run('document.activeElement.blur()')
  }
  return { ...hand, saved, became, box, row, from, choose, nameless, over, reach }
}

async function drawnWith(it, operations) {
  await it.load()
  await it.elsewhere(operations)
  const count = 3 + operations.filter(one => one.type === 'create_shape').length
  await it.until(() => it.count('.hicanvas-new-editor [data-shape-id]'), drawn => drawn === count, `画板上有 ${count} 个形状`)
}

// A rectangle: every button on the bar and in 更多, the bar following the board, gone while dragged.
async function shapesPart(it, report) {
  await drawnWith(it, [shape('g', 'geo', 560, 300, { w: 180, h: 120, fill: 'solid' })])
  const { click, there, key, became, from, choose, nameless, over, reach, box, saved } = walking(it)
  const prop = name => one => one.props[name]
  await choose([650, 360], 'g')
  await over('g', '图形')
  assert.equal(await nameless(), 0)
  await it.picture('bar-shape')
  await reach()

  await click(button('bar.colour'))
  await click(button('style.color.red'))
  await became('g', prop('color'), 'red', '颜色存下')
  await it.picture('bar-colours')
  key('Escape')
  await there('.st-colour-pop', 0)
  for (const [key_, value] of [['fill', 'none'], ['fill', 'solid'], ['size', 's'], ['size', 'xl'], ['size', 'm'], ['size', 'l'], ['dash', 'dotted'],
    ['dash', 'solid'], ['dash', 'draw'], ['dash', 'dashed']]) {
    await click(button(`style.${key_}.${value}`))
    await became('g', prop(key_), value, `${key_} ${value} 存下`)
  }
  await from('bar.more', '填充', button('style.fill.pattern'))
  await became('g', prop('fill'), 'pattern', '斜线填充存下')
  await from('bar.more', '形状', button('style.geo.ellipse'))
  await became('g', prop('geo'), 'ellipse', '形状换成椭圆')
  await from('bar.more', '不透明度', button('style.opacity.0.5'))
  await became('g', one => one.opacity, 0.5, '不透明度存下')
  it.undo()
  await became('g', one => one.opacity, 1, '⌘Z 退回不透明度')

  // Zoomed and moved, it goes with the shape, and its buttons are not drawn again.
  await it.run(`window.__drawn = 0
    const bar = document.querySelector('${bar}')
    new MutationObserver(list => { window.__drawn += list.filter(one => !(one.target === bar && one.type === 'attributes')).length })
      .observe(bar, { subtree: true, childList: true, attributes: true, characterData: true })`)
  const before = await box(bar)
  it.page.sendInputEvent({ type: 'mouseWheel', x: 900, y: 500, deltaX: 30, deltaY: 40, canScroll: true })
  await it.until(() => box(bar), now => now[0] !== before[0] || now[1] !== before[1], '跟着画板走')
  await it.settle()
  await over('g', '挪过画板')
  it.page.sendInputEvent({ type: 'mouseWheel', x: 900, y: 500, deltaX: 0, deltaY: -40, canScroll: true, modifiers: ['control'] })
  await it.settle()
  await over('g', '缩放过')
  assert.equal(await it.run('window.__drawn'), 0, '缩放和拖画板时工具条的钮不重画')

  // While it is dragged the bar is gone; let go, it is back over where the shape now is.
  const [left, top, right, bottom] = await box(onBoard('g'))
  const middle = [Math.round((left + right) / 2), Math.round((top + bottom) / 2)]
  it.page.sendInputEvent({ type: 'mouseMove', x: middle[0], y: middle[1] })
  it.page.sendInputEvent({ type: 'mouseDown', x: middle[0], y: middle[1], button: 'left', clickCount: 1 })
  it.page.sendInputEvent({ type: 'mouseMove', x: middle[0] + 60, y: middle[1] + 40, modifiers: ['leftButtonDown'] })
  await there(bar, 0)
  it.page.sendInputEvent({ type: 'mouseUp', x: middle[0] + 60, y: middle[1] + 40, button: 'left', clickCount: 1 })
  await there(bar)
  await it.settle()
  await over('g', '拖过')

  // Reloaded, what was set is still there and the bar says so.
  await reloadWith(it, 4)
  const [a, b, c, d] = await box(onBoard('g'))
  await choose([Math.round((a + c) / 2), Math.round((b + d) / 2)], 'g')
  await there(`${button('style.size.l')}[aria-checked="true"]`)
  await there(`${button('style.dash.dashed')}[aria-pressed="true"]`)
  report.kept = (await saved('g')).props
}

// Words and lines: each kind's own buttons, and words in a shape.
async function wordsPart(it, report) {
  await drawnWith(it, [
    shape('t', 'text', 300, 240, { richText: toRichText('文字') }),
    shape('n', 'note', 520, 200, { richText: toRichText('便签') }),
    shape('w', 'geo', 820, 220, { w: 180, h: 120, fill: 'solid', richText: toRichText('字') }),
    shape('r', 'arrow', 320, 540, { start: { x: 0, y: 0 }, end: { x: 140, y: 80 } }),
    shape('l', 'line', 560, 540, { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 140, y: 80 } } }),
  ])
  const { click, became, from, choose, nameless, box } = walking(it)
  const prop = name => one => one.props[name]
  const centre = async id => {
    const [left, top, right, bottom] = await box(onBoard(id))
    return [Math.round((left + right) / 2), Math.round((top + bottom) / 2)]
  }
  await choose(await centre('t'), 't')
  assert.equal(await nameless(), 0)
  await from('bar.font', button('style.font.serif'))
  await became('t', prop('font'), 'serif', '字体存下')
  await from('bar.size', button('style.size.l'))
  await became('t', prop('size'), 'l', '大小存下')
  await click(button('style.align.end'))
  await became('t', prop('textAlign'), 'end', '靠右存下')
  await it.picture('bar-text')

  await choose(await centre('n'), 'n')
  await click(button('style.align.start'))
  await became('n', prop('align'), 'start', '便签靠左')
  await from('bar.more', '上下对齐', button('style.verticalAlign.start'))
  await became('n', prop('verticalAlign'), 'start', '便签靠上')

  await choose(await centre('w'), 'w')
  await from('bar.font', button('style.font.mono'))
  await became('w', prop('font'), 'mono', '图形里的字换字体')
  await click(button('style.align.start'))
  await became('w', prop('align'), 'start', '图形里的字靠左')

  await choose(await centre('r'), 'r')
  await from('bar.arrows', '起点', button('style.arrowheadStart.dot'))
  await became('r', prop('arrowheadStart'), 'dot', '箭头起点存下')
  await from('bar.arrows', '终点', button('style.arrowheadEnd.triangle'))
  await became('r', prop('arrowheadEnd'), 'triangle', '箭头终点存下')
  await from('bar.arrows', '路径', button('style.arrowKind.elbow'))
  await became('r', prop('kind'), 'elbow', '箭头改走折线')
  await it.picture('bar-arrow')

  await choose(await centre('l'), 'l')
  await click(button('style.spline.cubic'))
  await became('l', prop('spline'), 'cubic', '线改曲线')
  report.words = true
}

// A picture of one colour, in the file the asset tool is given.
function picture(width, height, colour) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const rows = Buffer.concat(Array(height).fill(Buffer.from([0, ...Array(width).fill(colour).flat()])))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

// A picture: flipped, turned, described, saved, replaced, and cropped all the way through.
async function picturesPart(it, report, output) {
  await it.load()
  const { click, there, key, shapes, added, from, nameless } = walking(it)
  const files = [['first.png', [80, 140, 220]], ['second.png', [220, 140, 80]]].map(([name, colour]) => ({ path: join(output, name), colour }))
  for (const file of files) await writeFile(file.path, picture(320, 200, file.colour))
  const give = async act => {
    const chooser = it.playwright.waitForEvent('filechooser', { timeout: 10000 })
    await act()
    await (await chooser).setFiles(files.shift().path)
  }
  const image = await added(() => give(() => click(tool('asset'))), '放进来的图')
  const now = async () => (await shapes()).find(one => one.id === image.id)
  const became = (read, value, what) => it.until(async () => read(await now()), seen => seen === value, what)
  // Put in, it is not chosen yet: a press on it, in the middle of the view.
  it.press([600, 400])
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === image.id, '选中放进来的图')
  await there(bar)
  await it.settle()
  assert.equal(await nameless(), 0)
  await it.picture('bar-picture')

  await from('bar.more', button('bar.flip-x'))
  await became(one => one.props.flipX, true, '左右翻转存下')
  await from('bar.more', button('bar.flip-y'))
  await became(one => one.props.flipY, true, '上下翻转存下')
  await from('bar.more', button('bar.rotate-quarter'))
  await became(one => Math.round(one.rotation * 100) / 100, 1.57, '转 90° 存下')
  it.undo()
  await became(one => one.rotation, 0, '⌘Z 一步退回')
  await from('bar.more', button('tool.image-alt-text'))
  await there(button('media-toolbar.alt-text-input'))
  it.page.insertText('一张蓝图')
  await it.settle()
  await click(button('tool.media-alt-text-confirm'))
  await became(one => one.props.altText, '一张蓝图', '描述存下')
  await there(button('tool.image-crop'))
  const downloaded = it.downloads.length
  await from('bar.more', button('tool.image-download'))
  await it.until(() => it.downloads.length, count => count > downloaded, '原图下载下来')
  const asset = (await now()).props.assetId
  await give(() => from('bar.more', button('tool.image-replace')))
  await it.until(async () => (await now()).props.assetId, id => id !== asset, '换上了另一张图')

  // Cropped: zoomed by its buttons and its slider, to a shape, back to what it was, and done.
  const crop = async () => (await now()).props.crop
  const zoomed = () => it.run(`Math.round(document.querySelector('${bar} [role="slider"]').getAttribute('aria-valuenow'))`)
  await click(button('tool.image-crop'))
  await there(button('tool.image-crop-confirm'))
  assert.equal(await nameless(), 0)
  await click(`${bar} .st-crop-zoom > button:last-child`)
  await it.until(zoomed, value => value === 10, '放大一步')
  await click(`${bar} .st-crop-zoom > button:first-child`)
  await it.until(zoomed, value => value === 0, '缩回一步')
  await it.run(`document.querySelector('${bar} [role="slider"]').focus()`)
  key('Right')
  key('Right')
  await it.until(zoomed, value => value === 2, '方向键拨两格')
  await click(button('tool.image-aspect-ratio'))
  await click(button('bar.ratio.square'))
  await it.until(async () => (await crop()) && !(await crop()).isCircle, Boolean, '裁成方形')
  await click(button('bar.ratio.circle'))
  await it.until(async () => Boolean((await crop())?.isCircle), Boolean, '裁成圆形')
  await it.picture('bar-crop')
  key('Escape')
  await there('[role="menu"]', 0)
  await there(button('tool.image-crop'))
  await click(button('tool.image-crop'))
  await click(button('bar.crop-reset'))
  await it.until(async () => !(await crop())?.isCircle, Boolean, '还原')
  await click(button('tool.image-crop-confirm'))
  await there(button('tool.image-crop'))
  report.alt = (await now()).props.altText
}

export const studioBarParts = Object.freeze({
  'bar-shapes': { steps: shapesPart }, 'bar-words': { steps: wordsPart }, 'bar-pictures': { steps: picturesPart },
})
