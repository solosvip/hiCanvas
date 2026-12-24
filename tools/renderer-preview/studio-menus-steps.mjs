// The parts of the studio interface's check (./studio-check.mjs) for what comes up over the board (#949): the menu of a
// right press, row by row, the window a link is written in, the menu of a double press on nothing, and the notices.
// Each on a board of its own (./host-window.mjs). The clipboard the rows write and read is one in the page, never the
// computer's.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hands } from './studio-hands.mjs'

const menu = '[data-testid="context-menu"]', row = id => `[data-testid="context-menu.${id}"]`
const sub = name => `[data-testid="context-menu-sub.${name}-button"]`
const edgeA = [101, 140], blank = [900, 500]

const fakeClipboard = `(() => {
  let held = []
  const text = async () => (held.length ? (await held[0].getType('text/plain')).text() : '')
  const value = {
    write: async items => { held = items; window.heldItems = items },
    read: async () => held,
    writeText: async written => { await value.write([new ClipboardItem({ 'text/plain': new Blob([written], { type: 'text/plain' }) })]) },
    readText: text,
  }
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value })
  return 0
})()`

function menus(it) {
  const { there, shapes } = hands(it)
  // Pressed once it has stopped coming up: a menu pops in from a little smaller.
  const press = async selector => {
    await there(selector)
    it.press(await it.steady(() => it.centre(selector), `${selector} 停稳`))
    await it.settle()
  }
  const rightAt = async ([x, y]) => {
    it.page.sendInputEvent({ type: 'mouseMove', x, y })
    for (const type of ['mouseDown', 'mouseUp']) it.page.sendInputEvent({ type, x, y, button: 'right', clickCount: 1 })
    await it.settle()
    await there(menu)
  }
  const shut = () => there('.ui-menu', 0)
  // A picture of a menu or a window that has finished coming up.
  const picture = async name => {
    await it.until(() => it.run('document.getAnimations().filter(a => a.playState === "running").length'), n => n === 0, `${name} 停稳`)
    await it.picture(name)
  }
  const pick = async id => { await press(row(id)); await shut() }
  const labels = () => it.run(`[...document.querySelectorAll('${menu} .ui-menu-label')].map(e => e.textContent)`)
  const count = (n, what) => it.until(shapes, list => list.length === n, what)
  const heldTypes = () => it.run('(window.heldItems ?? []).flatMap(item => [...item.types])')
  const heldText = () => it.run(`(async () => window.heldItems?.[0]?.types.includes('text/plain')
    ? (await (await window.heldItems[0].getType('text/plain')).text()).slice(0, 200) : null)()`)
  const one = async name => (await shapes()).find(shape => shape.id === `shape:${name}`)
  return { press, rightAt, shut, pick, labels, count, heldTypes, heldText, one, picture }
}

async function ready(it) {
  await it.load()
  await it.run(fakeClipboard)
}

// One shape chosen: every row of the first two groups and the last, each with what it does.
async function rightPart(it, report) {
  await ready(it)
  const { rightAt, press, pick, labels, count, heldTypes, one, shut, picture } = menus(it)
  const { key, shapes, there, taken } = hands(it)
  await rightAt(edgeA)
  report.rectangle = await labels()
  assert.deepEqual(report.rectangle, [
    '剪切', '复制', '粘贴', '再制一份', '全选', '上下顺序', '扁平化成图片', '编辑链接', '锁定',
    '复制为图片', '复制为 SVG', '导出…', '删除'])
  await picture('menu-chosen')
  await pick('duplicate')
  await count(4, '再制一份')
  it.undo()
  await count(3, '撤销再制')
  await rightAt(edgeA)
  await pick('copy')
  await it.until(heldTypes, types => types.length > 0, '复制到页面里的剪贴板')
  await rightAt(blank)
  await pick('paste')
  await count(4, '粘贴')
  it.undo()
  await count(3, '撤销粘贴')
  await rightAt(edgeA)
  await pick('cut')
  await count(2, '剪切')
  it.undo()
  await count(3, '撤销剪切')

  // Locked, only reading it and its lock are left.
  await rightAt(edgeA)
  await pick('toggle-lock')
  await it.until(() => one('a'), shape => shape.isLocked, '锁定')
  await rightAt(edgeA)
  assert.deepEqual(await labels(), ['复制', '粘贴', '全选', '解锁', '复制为图片', '复制为 SVG', '导出…'])
  await pick('toggle-lock')
  await it.until(() => one('a'), shape => !shape.isLocked, '解锁')

  await rightAt(edgeA)
  await press(sub('order'))
  await there(row('bring-to-front'))
  assert.deepEqual(await it.run(`[...document.querySelectorAll('.ui-menu:not(.st-at-point) .ui-menu-label')].map(e => e.textContent)`),
    ['移到最上', '上移一层', '下移一层', '移到最下'])
  await picture('menu-order')
  await pick('bring-to-front')
  await it.until(async () => [await one('a'), await one('b'), await one('c')], ([a, b, c]) => a.index > b.index && a.index > c.index, '移到最上')
  await rightAt(edgeA)
  await pick('flatten-to-image')
  await it.until(shapes, list => list.length === 3 && list.filter(shape => shape.type === 'image').length === 1, '扁平化成图片')
  it.undo()
  await it.until(shapes, list => list.every(shape => shape.type === 'geo'), '撤销扁平化')

  await rightAt(edgeA)
  await pick('delete')
  await count(2, '删除')
  it.undo()
  await count(3, '撤销删除')

  // By the keys alone: all chosen, the menu opened on its first row, one down and taken; the board has the keys after.
  key('a', ['meta'])
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.length === 3, '全选')
  key('Return', ['meta', 'shift'])
  await there(menu)
  await it.until(() => it.run('document.activeElement?.getAttribute("data-testid")'), id => id === 'context-menu.cut', '键盘打开停在第一行')
  key('Down')
  key('Down')
  key('Down')
  await it.until(() => it.run('document.activeElement?.getAttribute("data-testid")'), id => id === 'context-menu.duplicate', '下到再制一份')
  key('Return')
  await shut()
  await count(6, '键盘再制')
  key('h')
  await taken('hand')
}

// The rows that take what is chosen elsewhere, the ones for more than one, the empty board's and the link.
async function rightOutPart(it, report) {
  await ready(it)
  const { rightAt, press, pick, labels, count, heldTypes, heldText, one, shut, picture } = menus(it)
  const { key, shapes, there } = hands(it)
  await rightAt(edgeA)
  await pick('copy-as-png')
  await it.until(heldTypes, types => types.includes('image/png'), '复制为图片')
  await rightAt(edgeA)
  await pick('copy-as-svg')
  await it.until(heldText, written => written?.includes('<svg'), '复制为 SVG')
  // 导出… opens its window, on what was pressed.
  await rightAt(edgeA)
  await pick('export')
  await there('.st-export')
  assert.equal(await it.run(`document.querySelector('.st-segment[aria-checked="true"]').textContent`), '选中的')
  key('Escape')
  await there('.ui-dialog', 0)

  // Three chosen: grouping and arranging.
  key('a', ['meta'])
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.length === 3, '全选')
  await rightAt(edgeA)
  const three = await labels()
  assert.ok(['上下顺序', '排列', '组合'].every(name => three.includes(name)), three.join())
  await pick('group')
  await count(4, '组合')
  await rightAt(edgeA)
  await pick('ungroup')
  await count(3, '解组')
  await rightAt(edgeA)
  await press(sub('arrange'))
  await pick('align-left')
  await it.until(shapes, list => new Set(list.map(shape => Math.round(shape.x))).size === 1, '左对齐')
  it.undo()
  await it.until(shapes, list => new Set(list.map(shape => Math.round(shape.x))).size === 3, '撤销左对齐')

  // The link, written in a window of the studio's.
  it.press([900, 500])
  await it.settle()
  await rightAt(edgeA)
  await pick('edit-link')
  await there('.ui-dialog .st-field')
  assert.equal(await it.run(`document.querySelector('.ui-dialog-title').textContent`), '编辑链接')
  await it.until(() => it.run('document.activeElement?.className'), name => name === 'st-field', '链接框里有光标')
  await picture('link-window')
  it.page.insertText('https://example.com/a')
  await it.settle()
  key('Return')
  await there('.ui-dialog', 0)
  await it.until(() => one('a'), shape => shape.props.url === 'https://example.com/a', '链接存下')
  // Opened again with the address chosen: what will not do as one leaves the link to be taken away.
  await rightAt(edgeA)
  await pick('edit-link')
  await there('.ui-dialog .st-field')
  await it.until(() => it.run('document.activeElement?.className'), name => name === 'st-field', '再开时链接框里有光标')
  it.page.insertText('ftp://example.com')
  await press('.ui-dialog .st-btn[data-tone="danger"]')
  await there('.ui-dialog', 0)
  await it.until(() => one('a'), shape => shape.props.url === '', '链接去掉')
  await shut()

  // The empty board's, last: fitting the content moves the shapes on screen.
  await it.until(async () => (await it.beside('view-state'))?.camera, Boolean, '视角存下')
  await rightAt(blank)
  report.blank = await labels()
  assert.deepEqual(report.blank, ['粘贴', '放图片', '全选', '看全部内容', '复制为图片', '复制为 SVG', '导出…'])
  await picture('menu-blank')
  let choosers = 0
  it.playwright.on('filechooser', () => { choosers++ })
  await pick('picture')
  await it.until(() => choosers, n => n === 1, '放图片叫出选文件')
  await rightAt(blank)
  await pick('select-all')
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.length === 3, '全选')
  const camera = async () => (await it.beside('view-state'))?.camera
  const before = await camera()
  it.page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX: -300, deltaY: -200 })
  const moved = await it.until(camera, now => now && now.x !== before.x, '拖走画板')
  await rightAt(blank)
  await pick('fit-all')
  await it.until(camera, now => now.x !== moved.x, '看全部内容')
}

// The menu of a double press on nothing: what it offers, and each thing made where the press was.
async function createPart(it, report) {
  await ready(it)
  const { press, shut, picture } = menus(it)
  const { key, shapes, there } = hands(it)
  const list = '[data-testid="create-menu"]', where = [900, 500]
  const twice = async ([x, y] = where) => {
    it.page.sendInputEvent({ type: 'mouseMove', x, y })
    await it.page.doubleClick(x, y)
    await it.settle()
    await there(list)
  }
  const made = async (kind, what) => {
    const before = new Set((await shapes()).map(shape => shape.id))
    await twice()
    await press(`[data-testid="create-menu.${kind}"]`)
    await shut()
    return async () => (await it.until(async () => (await shapes()).filter(shape => !before.has(shape.id)), found => found.length === 1, what))[0]
  }
  const centred = (shape, w, h, what) =>
    assert.ok(Math.abs(shape.x + w / 2 - where[0]) <= 1 && Math.abs(shape.y + h / 2 - where[1]) <= 1, `${what} 在按下的那一点 ${shape.x},${shape.y}`)

  await twice()
  report.create = await it.run(`[...document.querySelectorAll('${list} .ui-menu-label')].map(e => e.textContent)`)
  assert.deepEqual(report.create, ['文字', '放图片', 'AI 图片', '画框', '便签', '粘贴'])
  assert.equal(await it.run(`document.querySelector('${list} .st-menu-title').textContent`), '在这里新建')
  assert.equal((await shapes()).length, 3, '弹菜单时没有先打出字')
  await picture('create-menu')
  key('Escape')
  await shut()

  // 便签 and 文字 are typed in at once; Escape leaves the words.
  for (const [kind, type] of [['note', 'note'], ['text', 'text']]) {
    const get = await made(kind, type)
    await there('[contenteditable="true"]')
    it.page.insertText('合成')
    await it.settle()
    key('Escape')
    await there('[contenteditable="true"]', 0)
    assert.equal((await get()).type, type)
    // Taken away again: the next double press is at the same point.
    it.undo()
    await it.until(shapes, all => all.length === 3, `撤销${kind}`)
  }

  const frame = await (await made('frame', '画框'))()
  assert.equal(frame.type, 'frame')
  centred(frame, frame.props.w, frame.props.h, '画框')
  it.undo()
  await it.until(shapes, all => all.length === 3, '撤销画框')
  const holder = await (await made('ai-image', 'AI 图片框'))()
  assert.ok(holder.meta.cowartAiImageHolder, 'AI 图片框')
  centred(holder, holder.props.w, holder.props.h, 'AI 图片框')
  it.undo()
  await it.until(shapes, all => all.length === 3, '撤销 AI 图片框')

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  it.playwright.on('filechooser', chooser => chooser.setFiles({ name: '合成.png', mimeType: 'image/png', buffer: png }))
  const image = await (await made('picture', '放图片'))()
  assert.equal(image.type, 'image')
  centred(image, image.props.w, image.props.h, '图片')

  // By the keys: the menu is up, down twice from its first row is AI 图片.
  it.press([60, 700])
  await it.settle()
  await twice([700, 650])
  key('Down')
  key('Down')
  key('Down')
  await it.until(() => it.run('document.activeElement?.getAttribute("data-testid")'), id => id === 'create-menu.ai-image', '键盘走到 AI 图片')
  key('Return')
  await shut()
  await it.until(shapes, all => all.some(shape => shape.meta.cowartAiImageHolder), '键盘放下 AI 图片框')
}

// The export window (⌘⇧E): the whole board or what is chosen, PNG or SVG, with and without the board's colour, and
// what each file turns out to be.
async function exportPart(it, report) {
  await ready(it)
  const { press, picture } = menus(it)
  const { key, there } = hands(it)
  const segment = (label, n) => `.st-segments[aria-label="${label}"] .st-segment:nth-child(${n})`
  const open = async () => {
    key('e', ['meta', 'shift'])
    await there('.st-export')
    await it.steady(() => it.centre('.ui-dialog'), '导出窗口停稳')
  }
  let made = 0
  const saved = async () => {
    await there('.ui-dialog', 0)
    const file = (await it.until(() => it.downloads, list => list.length > made && list[made].state === 'completed', '文件存下'))[made++]
    return { name: file.name, bytes: readFileSync(file.path) }
  }
  const go = () => press('.ui-dialog .st-btn[data-tone="brand"]')
  // A PNG says its size in its head; a corner of it says whether there is colour behind.
  const size = bytes => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  const corner = bytes => it.run(`(async () => {
    const image = new Image()
    image.src = 'data:image/png;base64,${bytes.toString('base64')}'
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), pen = canvas.getContext('2d')
    pen.drawImage(image, 0, 0)
    return pen.getImageData(0, 0, 1, 1).data[3]
  })()`)
  const rects = bytes => bytes.toString('utf8').split('<rect').length

  // Nothing chosen: the whole board is all there is to say. By the keys alone, the button has them.
  await open()
  assert.equal(await it.run(`document.querySelector('.st-segments[aria-label="导出什么"]')`), null)
  await picture('export-window')
  await it.until(() => it.run('document.activeElement?.dataset.tone'), tone => tone === 'brand', '焦点在导出钮')
  key('Return')
  const wholePng = await saved()
  await open()
  await press(segment('格式', 2))
  await go()
  const wholeSvg = await saved()

  it.press(edgeA)
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === 'shape:a', '点中矩形 a')
  await open()
  await press(segment('导出什么', 2))
  await picture('export-window-chosen')
  await go()
  const chosenPng = await saved()
  await open()
  await press(segment('导出什么', 2))
  await press(segment('格式', 2))
  await go()
  const chosenSvg = await saved()
  await open()
  await press('.ui-dialog [role="switch"]')
  await go()
  const clearPng = await saved()
  await open()
  await press(segment('格式', 2))
  await go()
  const clearSvg = await saved()

  const files = [wholePng, wholeSvg, chosenPng, chosenSvg, clearPng, clearSvg]
  report.files = files.map(file => [file.name, file.bytes.length])
  assert.deepEqual(files.map(file => file.name.split('.').pop()), ['png', 'svg', 'png', 'svg', 'png', 'svg'])
  assert.ok(size(chosenPng.bytes)[0] < size(wholePng.bytes)[0] && size(chosenPng.bytes)[1] < size(wholePng.bytes)[1], '选中的那张小')
  assert.deepEqual(size(clearPng.bytes), size(wholePng.bytes))
  assert.ok(chosenSvg.bytes.length < wholeSvg.bytes.length, '选中的那份 SVG 短')
  assert.deepEqual([await corner(wholePng.bytes), await corner(clearPng.bytes)], [255, 0], '带底色和不带')
  assert.equal(rects(wholeSvg.bytes) - rects(clearSvg.bytes), 1, '底色是一个矩形')
  // The switch stays as turned, for the menus' 复制为图片 as well.
  await open()
  assert.equal(await it.run(`document.querySelector('.ui-dialog [role="switch"]').getAttribute('aria-checked')`), 'false')
  key('Escape')
  await there('.ui-dialog', 0)
}

// The short notices over the dock, the long one of what is not saved, and both over an open window.
async function noticesPart(it, report) {
  await ready(it)
  const { there, key } = hands(it)
  const box = selector => it.run(`(r => [r.left, r.top, r.right, r.bottom].map(Math.round))(document.querySelector('${selector}').getBoundingClientRect())`)
  const style = (selector, name) => it.run(`getComputedStyle(document.querySelector('${selector}')).${name}`)
  it.page.sendInputEvent({ type: 'mouseMove', x: 300, y: 300 })
  await it.api('/api/agent/requests', 'POST', { prompt: '合成请求' })
  await there('.hicanvas-toast')
  await it.steady(() => box('.hicanvas-toast'), '短提示停稳')
  const [toast, dock] = [await box('.hicanvas-toast'), await box('.st-dock')]
  report.toast = toast
  report.dock = dock
  assert.ok(Math.abs((toast[0] + toast[2]) / 2 - (dock[0] + dock[2]) / 2) <= 1, `和工具条同一条中线 ${toast} ${dock}`)
  assert.equal(dock[1] - toast[3], 12, '短提示在工具条上面 12')
  assert.equal(await style('.hicanvas-toast', 'backgroundColor'), 'rgb(27, 35, 48)')
  await it.picture('notice')
  const centre = [Math.round((toast[0] + toast[2]) / 2), Math.round((toast[1] + toast[3]) / 2)]
  key(',', ['meta'])
  await there('.ui-dialog')
  await it.steady(() => box('.ui-dialog'), '窗口停稳')
  const top = await it.run(`Boolean(document.elementFromPoint(${centre[0]}, ${centre[1]})?.closest('.hicanvas-toast'))`)
  assert.ok(top, '窗口开着时短提示在最上面')
  await it.picture('notice-over-window')
  // Closed from its own button, the window stays.
  it.press(await it.centre('.hicanvas-toast-close'))
  await there('.hicanvas-toast', 0)
  await there('.ui-dialog')
  key('Escape')
  await there('.ui-dialog', 0)

  it.block(['POST /api/canvas/operations'])
  it.press(edgeA)
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === 'shape:a', '点中矩形 a')
  key('Backspace')
  await there('.hicanvas-save-feedback')
  await it.steady(() => box('.hicanvas-save-feedback'), '长提示停稳')
  assert.equal(await style('.hicanvas-save-feedback', 'backgroundColor'), 'rgb(255, 255, 255)')
  const [card, wide] = [await box('.hicanvas-save-feedback'), await it.run('innerWidth')]
  assert.ok(Math.abs((card[0] + card[2]) / 2 - wide / 2) <= 1 && card[1] >= 64, `长提示居中、在上面那条下面 ${card} ${wide}`)
  await it.picture('notice-unsaved')
  it.block([])
  it.press(await it.centre('.hicanvas-save-feedback button'))
  await there('.hicanvas-save-feedback', 0)
  await it.until(() => hands(it).shapes(), list => list.length === 2, '删掉的存上了')
  // What the held save brought about.
  it.failedLoads.splice(0)
  it.errors.splice(0)
}

// An empty board, one dragged out of view, and a frame too big for the window.
async function hintsPart(it) {
  const { there, click, key, shapes } = hands(it)
  const hint = id => `[data-testid="hint.${id}"]`, count = n => it.until(shapes, all => all.length === n, `画板上 ${n} 个`)
  const picture = async name => {
    await it.until(() => it.run('document.getAnimations().filter(a => a.playState === "running").length'), n => n === 0, '动画放完')
    await it.picture(name)
  }
  const wheel = (deltaX, deltaY) => it.page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX, deltaY })
  const box = selector => it.run(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.left, r.top] })()`)
  const at = (x, y) => found => Math.abs(found[0] - x) < 2 && Math.abs(found[1] - y) < 2
  await there(hint('empty'), 0)

  // A frame drawn, then dragged so that its top is above the window: its name stays under the bar, at its left side.
  key('f')
  it.page.sendInputEvent({ type: 'mouseMove', x: 700, y: 200 })
  it.page.sendInputEvent({ type: 'mouseDown', x: 700, y: 200, button: 'left', clickCount: 1 })
  it.page.sendInputEvent({ type: 'mouseMove', x: 1100, y: 700, button: 'left' })
  it.page.sendInputEvent({ type: 'mouseUp', x: 1100, y: 700, button: 'left', clickCount: 1 })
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

export const studioMenuParts = Object.freeze({
  hints: { steps: hintsPart },
  right: { steps: rightPart }, 'right-out': { steps: rightOutPart }, create: { steps: createPart }, 'export': { steps: exportPart },
  notices: { steps: noticesPart },
})
