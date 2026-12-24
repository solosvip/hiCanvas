// The parts of the studio interface's check (./studio-check.mjs) for the bar over what is chosen (#948): each kind of
// thing chosen (drawn things, words, pictures; several, a frame, a group, a locked one; a video, a web page, slides),
// its buttons pressed, and what the local service then keeps. The three hollow rectangles of the board are joined by
// things of their own (another hand's).
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { toRichText } from '@tldraw/tlschema'
import { hands, tool } from './studio-hands.mjs'
import { reloadWith } from './studio-steps.mjs'
import { base64 as mp4 } from './video-data-grid-mp4.js'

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
  // The link window opens once the menu has closed, with the caret in it.
  await from('bar.more', button('bar.link'))
  await it.until(() => it.run('document.activeElement?.className'), name => name === 'st-field', '链接框里有光标')
  it.page.insertText('https://example.com/a')
  await it.settle()
  key('Enter')
  await became('g', prop('url'), 'https://example.com/a', '链接存下')
  await there('.st-link', 0)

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

// Several things: lined up, tidied, grouped and taken apart, made one picture, saved. Then a frame and a locked one.
async function thingsPart(it, report) {
  const solid = (id, x, y) => shape(id, 'geo', x, y, { w: 120, h: 80, fill: 'solid' })
  await drawnWith(it, [
    solid('p', 560, 260), solid('q', 740, 300), solid('s', 660, 460),
    shape('f', 'frame', 140, 520, { w: 260, h: 180 }), { ...shape('in', 'geo', 40, 40, { w: 100, h: 60, fill: 'solid' }), parentId: 'shape:f' },
  ])
  const { click, there, key, shapes, saved, became, nameless } = walking(it)
  const at = async id => { const record = await saved(id); return `${Math.round(record.x)},${Math.round(record.y)}` }
  const chooseAll = async () => {
    it.press([620, 300])
    for (const point of [[800, 340], [720, 500]]) it.press(point, [], ['shift'])
    await it.until(() => it.beside('selection'), value => value?.selectedShapes?.length === 3, '选中三样')
    await there(bar)
    await it.settle()
  }
  await chooseAll()
  assert.equal(await it.run(`document.querySelector('${bar} .st-bar-note').textContent`), '3 样')
  assert.equal(await nameless(), 0)
  await it.picture('bar-many')
  // The ways to line up stay up, to be tried one after another; Esc puts them away.
  await click(button('bar.arrange'))
  await click(button('bar.align-left'))
  await it.until(() => at('q'), seen => seen === '560,300', '左对齐存下')
  key('Escape')
  await there('.st-align', 0)
  it.undo()
  await it.until(() => at('q'), seen => seen === '740,300', '⌘Z 退回对齐')
  await click(button('bar.pack'))
  await it.until(() => at('q'), seen => seen !== '740,300', '整理存下')
  it.undo()
  await it.until(() => at('q'), seen => seen === '740,300', '⌘Z 退回整理')

  await click(button('bar.group'))
  await there(button('bar.ungroup'))
  await click(button('bar.ungroup'))
  await there(button('bar.arrange'))

  // 透明 stays as it is set, the menu up; the picture is made once the menu has closed.
  await click(button('bar.export'))
  await click(button('bar.transparent'))
  await there(`${button('bar.transparent')}[aria-checked="true"]`)
  const downloaded = it.downloads.length
  await click(button('bar.export-as-png'))
  await it.until(() => it.downloads.length, count => count > downloaded, '导出下载下来')
  await there('[role="menu"]', 0)
  await click(button('bar.merge'))
  await it.until(async () => (await shapes()).filter(one => one.type === 'image').length, count => count === 1, '合成一张图')
  it.undo()
  await it.until(async () => (await shapes()).filter(one => one.type === 'image').length, count => count === 0, '⌘Z 退回合成')

  // A frame: fitted to what is in it, and taken off.
  const frame = async () => {
    it.press([141, 640])
    await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === 'shape:f', '选中画框')
    await there(button('bar.fit-frame'))
    await it.settle()
  }
  await frame()
  assert.equal(await nameless(), 0)
  await it.picture('bar-frame')
  await click(button('bar.fit-frame'))
  await became('f', one => one.props.w, 200, '贴合内容')
  it.undo()
  await became('f', one => one.props.w, 260, '⌘Z 退回贴合')
  await click(button('bar.remove-frame'))
  await it.until(async () => (await shapes()).some(one => one.id === 'shape:f'), kept => !kept, '拆掉画框')
  it.undo()
  await it.until(async () => (await shapes()).some(one => one.id === 'shape:f'), Boolean, '⌘Z 退回画框')

  // Locked (by another hand): the right press chooses it, and the bar unlocks it.
  await it.elsewhere([{ type: 'toggle_lock', ids: ['shape:p'] }])
  await became('p', one => one.isLocked, true, '锁上')
  it.press([900, 640])
  await there(bar, 0)
  for (const type of ['mouseDown', 'mouseUp']) it.page.sendInputEvent({ type, x: 620, y: 300, button: 'right', clickCount: 1 })
  // The menu of the right press is put away, and the choice stays.
  await there('[role="menu"]')
  key('Escape')
  await there('[role="menu"]', 0)
  await there(button('bar.unlock'))
  await it.settle()
  await it.picture('bar-locked')
  await click(button('bar.unlock'))
  await became('p', one => one.isLocked, false, '解锁存下')
  report.things = true
}

// A video, a web page hiCanvas made and a slide set with a page.
async function mediaPart(it, report, output) {
  await it.load()
  const { click, there, key, shapes, added, saved, nameless, box } = walking(it)
  const files = ['film.mp4', 'again.mp4'].map(name => join(output, name))
  for (const file of files) await writeFile(file, Buffer.from(mp4, 'base64'))
  const give = async act => {
    const chooser = it.playwright.waitForEvent('filechooser', { timeout: 10000 })
    await act()
    await (await chooser).setFiles(files.shift())
  }
  const video = await added(() => give(() => click(tool('asset'))), '放进来的视频')
  const chosen = async id => {
    await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === id, `选中 ${id}`)
    await there(bar)
    await it.settle()
    assert.equal(await nameless(), 0)
  }
  it.press([600, 400])
  await chosen(video.id)
  await it.picture('bar-video')
  let downloaded = it.downloads.length
  await click(button('tool.video-download'))
  await it.until(() => it.downloads.length, count => count > downloaded, '视频下载下来')
  await click(button('tool.video-alt-text'))
  await there(button('media-toolbar.alt-text-input'))
  it.page.insertText('一段方格')
  await it.settle()
  await click(button('tool.media-alt-text-confirm'))
  await it.until(async () => (await shapes()).find(one => one.id === video.id).props.altText, seen => seen === '一段方格', '视频的描述存下')
  const asset = (await shapes()).find(one => one.id === video.id).props.assetId
  await give(() => click(button('tool.video-replace')))
  await it.until(async () => (await shapes()).find(one => one.id === video.id).props.assetId, id => id !== asset, '换上了另一段')

  const made = (id, x, y, props, extra) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'embed', x, y,
    props: { ...props, url: `data:text/html,<h1>${id}</h1>` }, meta: { cowartHtmlDraft: true }, ...extra })
  await it.elsewhere([
    made('page', 100, 430, { w: 300, h: 200 }),
    { ...shape('deck', 'frame', 760, 480, { w: 360, h: 220 }), meta: { cowartAiSlides: true } },
    made('slide', 20, 20, { w: 320, h: 180 }, { parentId: 'shape:deck' }),
  ])
  // Drawn, not merely saved: a press before the window has them chooses nothing.
  await there(onBoard('page'))
  await there(onBoard('slide'))
  await it.settle()
  it.press([250, 530])
  await chosen('shape:page')
  await it.picture('bar-page')
  const words = button('tool.cowart-html-draft-dom-edit')
  await click(words)
  await there(`${words}[data-embed-action="finish-interaction"]`)
  await click(words)
  await there(`${words}:not([data-embed-action])`)
  await click(button('tool.cowart-export-html-shape:page'))
  downloaded = it.downloads.length
  await click(button('bar.export-html'))
  await it.until(() => it.downloads.length, count => count > downloaded, '网页导出下载下来')
  await click(button('bar.more'))
  await there('[role="menu"] [data-testid^="tool.cowart-"]', 2)
  key('Escape')
  await there('[role="menu"]', 0)

  it.press([761, 590])
  await chosen('shape:deck')
  // Over the frame's name, not on it.
  assert.ok((await box(bar))[3] <= (await box(onBoard('deck')))[1] - 24, '幻灯片的工具条压着名字')
  await it.picture('bar-slides')
  await there(button('tool.cowart-export-slides-shape:deck'))
  await there(button('tool.cowart-slides-present'), 0)
  await click(button('bar.more'))
  await there('[role="menu"] [data-testid^="tool.cowart-"]', 1)
  report.media = true
}

export const studioBarParts = Object.freeze({
  'bar-shapes': { steps: shapesPart }, 'bar-words': { steps: wordsPart }, 'bar-pictures': { steps: picturesPart },
  'bar-things': { steps: thingsPart }, 'bar-media': { steps: mediaPart },
})
