// The parts of the studio interface's check (./studio-check.mjs) for what comes up over the board (#949): the menu of a
// right press, row by row, the window a link is written in, and the notices. Each on a board of its own
// (./host-window.mjs). The clipboard the rows write and read is one in the page, never the computer's.
import assert from 'node:assert/strict'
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
    '复制为图片', '复制为 SVG', '导出为', '删除'])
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
  assert.deepEqual(await labels(), ['复制', '粘贴', '全选', '解锁', '复制为图片', '复制为 SVG', '导出为'])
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
  for (const format of ['svg', 'png']) {
    await rightAt(edgeA)
    await press(sub('export-as'))
    await pick(`export-as-${format}`)
    await it.until(() => it.downloads.map(file => file.name.split('.').pop()), made => made.includes(format), `导出 ${format}`)
  }
  report.downloads = it.downloads.map(file => [file.name, file.state])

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
  assert.deepEqual(report.blank, ['粘贴', '放图片', '全选', '看全部内容', '复制为图片', '复制为 SVG', '导出为'])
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

export const studioMenuParts = Object.freeze({
  right: { steps: rightPart }, 'right-out': { steps: rightOutPart }, notices: { steps: noticesPart },
})
