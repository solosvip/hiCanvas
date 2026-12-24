// The parts of the studio interface's check (./studio-check.mjs, #946), each on a board of three hollow
// rectangles of its own (./host-window.mjs): what is pressed, keyed and drawn, and what the local
// service then keeps. Drawing is at the right of the board, clear of the three rectangles.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const tool = id => `[data-testid="tools.${id}"]`, more = id => `[data-testid="tools.more.${id}"]`
const groupButton = name => `[data-group="${name}"] > button`
const zoomButton = '[data-testid="minimap.zoom-menu-button"]', mapButton = '[data-testid="minimap.toggle-button"]'
// A free place on the board for the n-th thing drawn: five across, then the next row.
const slot = n => [640 + (n % 5) * 112, 60 + Math.floor(n / 5) * 108]
const picture = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

function hands(it) {
  const attribute = (selector, name) => it.run(`document.querySelector(${JSON.stringify(selector)})?.getAttribute(${JSON.stringify(name)}) ?? null`)
  const key = (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) it.page.sendInputEvent({ type, keyCode, modifiers }) }
  const there = (selector, n = 1) => it.until(() => it.count(selector), count => count === n, `${selector} ${n} 个`)
  const click = async selector => { await there(selector); it.press(await it.centre(selector)); await it.settle() }
  const move = ([x, y]) => it.page.sendInputEvent({ type: 'mouseMove', x, y })
  const taken = id => it.until(() => attribute(tool(id), 'aria-pressed'), value => value === 'true', `拿起 ${id}`)
  // What more a group has comes up while it is pointed at: the pointer goes elsewhere first, so that it arrives.
  const fromGroup = async (name, id) => {
    move([600, 620])
    await there('.st-flyout', 0)
    move(await it.centre(groupButton(name)))
    await click(more(id))
    await there('.st-flyout', 0)
  }
  const shapes = async () => Object.values((await it.api('/api/canvas')).snapshot.store).filter(record => record.typeName === 'shape')
  // The one shape an act adds, once the local service has it.
  const added = async (act, what) => {
    const before = new Set((await shapes()).map(shape => shape.id))
    await act()
    const list = await it.until(async () => (await shapes()).filter(shape => !before.has(shape.id)), found => found.length === 1, `${what}存进画板`)
    return list[0]
  }
  const drag = async ([x, y], by = 56) => { it.press([x, y], [[x + by / 2, y + by / 2], [x + by, y + by]]); await it.settle() }
  return { attribute, key, there, click, move, taken, fromGroup, shapes, added, drag }
}

async function reloadWith(it, count) {
  await it.page.loadURL(`${it.url}/?conversation=${it.board}&lang=zh-cn&ui=studio`)
  await it.until(async () => [await it.count('.hicanvas-new-editor-cover'), await it.count('.hicanvas-new-editor [data-shape-id]')],
    ([covered, drawn]) => !covered && drawn === count, `刷新后画板上有 ${count} 个形状`)
}

// The tools that make a shape: by its key and by a press, one thing drawn each way and saved.
async function shapesPart(it, report) {
  await it.load()
  const { key, click, taken, fromGroup, added, drag, shapes, attribute } = hands(it)
  const made = []
  const draw = async (id, check, { words } = {}) => {
    await taken(id)
    const at = slot(made.length)
    const shape = await added(async () => {
      if (!words) return drag(at)
      it.press(at)
      await it.until(() => it.count('.hicanvas-new-editor [contenteditable="true"]'), n => n > 0, `${id} 可以打字`)
      it.page.insertText('hi')
      await it.settle()
      key('Escape')
    }, id)
    assert.ok(check(shape), `${id} 画出来的是 ${shape.type} ${shape.props.geo ?? ''}`)
    made.push(id)
    await taken('select')
  }
  const geo = name => shape => shape.type === 'geo' && shape.props.geo === name, type = name => shape => shape.type === name
  for (const [id, code, check] of [['rectangle', 'r', geo('rectangle')], ['ellipse', 'o', geo('ellipse')], ['line', 'l', type('line')]]) {
    key(code)
    await draw(id, check)
    await fromGroup('shape', id)
    await draw(id, check)
  }
  for (const id of ['triangle', 'diamond', 'hexagon', 'star', 'cloud', 'heart', 'arrow']) {
    await fromGroup('shape', id)
    await draw(id, id === 'arrow' ? type('arrow') : geo(id))
  }
  for (const [id, code, options] of [['frame', 'f'], ['text', 't', { words: true }], ['note', 'n', { words: true }]]) {
    key(code)
    await draw(id, type(id), options)
    await click(tool(id))
    await draw(id, type(id), options)
  }
  // Other tools have been in hand since: the shape button still shows the last shape drawn with.
  assert.equal(await attribute(groupButton('shape'), 'data-testid'), 'tools.arrow')
  report.made = made
  await it.picture('shapes-drawn')
  assert.equal((await shapes()).length, 3 + made.length)
  await reloadWith(it, 3 + made.length)
}

// The tools that do not make a shape of their own kind, pictures, what is chosen beside the dock and
// the number keys.
async function pensPart(it, report, output) {
  await it.load()
  const { key, click, taken, fromGroup, shapes, added, drag, there, attribute } = hands(it)
  const place = () => it.place('.hicanvas-new-editor [data-shape-id="shape:a"]')
  // The two of the first button, by key and by press; then a press on the edge of a hollow rectangle picks it.
  key('h')
  await taken('hand')
  key('v')
  await taken('select')
  await fromGroup('hand', 'hand')
  await taken('hand')
  await fromGroup('hand', 'select')
  await taken('select')
  const [left, top] = await place()
  it.press([left + 1, top + 40])
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.[0]?.id === 'shape:a', '点中矩形 a')

  // Pen and highlighter, by key and by press; the eraser takes what was drawn; the laser leaves nothing.
  const strokes = []
  const stroke = async (id, type) => {
    await taken(id)
    const at = slot(strokes.length)
    const shape = await added(() => drag(at), id)
    assert.equal(shape.type, type)
    strokes.push({ id: shape.id, at })
    return shape
  }
  key('d')
  await stroke('draw', 'draw')
  await click(tool('draw'))
  await stroke('draw', 'draw')
  key('D', ['shift'])
  await stroke('highlight', 'highlight')
  await fromGroup('pen', 'highlight')
  await stroke('highlight', 'highlight')
  for (const [index, take] of [[0, () => key('e')], [1, () => fromGroup('pen', 'eraser')]]) {
    await take()
    await taken('eraser')
    const { id, at } = strokes[index]
    it.press([at[0] + 56, at[1]], [[at[0] + 28, at[1] + 28], [at[0], at[1] + 56]])
    await it.until(shapes, list => !list.some(shape => shape.id === id), '橡皮擦掉一笔')
    key('v')
    await taken('select')
  }
  const kept = (await shapes()).length
  for (const take of [() => key('k'), () => fromGroup('pen', 'laser')]) {
    await take()
    await taken('laser')
    await drag(slot(12))
    key('v')
    await taken('select')
  }
  assert.equal((await shapes()).length, kept)

  // Colour and weight of the next stroke, filling of the next shape.
  await fromGroup('pen', 'draw')
  await click('[data-testid="style.color.red"]')
  await click('[data-testid="style.size.xl"]')
  await it.picture('pen-strip')
  const styled = await added(() => drag(slot(14)), '挑过样式的一笔')
  assert.deepEqual([styled.props.color, styled.props.size], ['red', 'xl'])
  key('r')
  await taken('rectangle')
  await click('[data-testid="style.fill.solid"]')
  const filled = await added(() => drag(slot(15)), '填实的矩形')
  assert.equal(filled.props.fill, 'solid')

  // Pictures, by ⌘U and by the button.
  const file = join(output, 'picture.png')
  await writeFile(file, Buffer.from(picture, 'base64'))
  for (const take of [() => key('u', ['meta']), () => click(tool('asset'))]) {
    const image = await added(async () => {
      const chooser = it.playwright.waitForEvent('filechooser', { timeout: 10000 })
      await take()
      await (await chooser).setFiles(file)
    }, '放进来的图')
    assert.equal(image.type, 'image')
  }

  // The hand drags the board, which slides on after a quick release; nothing below needs a place on it.
  key('h')
  await taken('hand')
  const still = await place()
  it.press([700, 300], [[760, 330], [800, 350]])
  await it.until(place, at => at[0] - still[0] >= 98 && at[1] - still[1] >= 48, '抓手拖动画板')

  // 1–7 press what the dock shows, from the left: a group's button is what was last taken from it (the hand
  // above, for the first), and 2 is the pictures'.
  const face = async name => (await attribute(groupButton(name), 'data-testid')).slice('tools.'.length)
  const faces = [await face('hand'), await face('shape'), await face('pen')]
  assert.equal(faces[0], 'hand')
  for (const [number, id] of [['6', 'text'], ['7', 'note'], ['3', 'frame'], ['4', faces[1]], ['5', faces[2]], ['1', faces[0]]]) {
    key(number)
    await taken(id)
  }
  const chooser = it.playwright.waitForEvent('filechooser', { timeout: 10000 })
  key('2')
  await chooser
  await there('.st-dock')
  report.numbered = faces
}

// The zoom's menu, the minimap, the tools left alone as the board moves, what 专注模式 leaves.
async function viewPart(it, report) {
  await it.load()
  const { key, click, there, attribute, move, taken } = hands(it)
  const said = () => attribute(zoomButton, 'aria-label')
  const zoom = name => it.until(said, value => value === `缩放 — ${name}`, `缩放到 ${name}`)
  const box = selector => it.run(`(r => r && [r.left, r.width])(document.querySelector('${selector}')?.getBoundingClientRect())`)
  const row = id => `[data-testid="zoom-menu.${id}"]`
  await zoom('100%')
  const strip = await box('.st-strip'), dock = await box('.st-dock')
  const camera = async () => (await it.beside('view-state'))?.camera ?? null
  await click(zoomButton)
  await there('.ui-menu-item', 5)
  assert.equal(await attribute(row('zoom-to-selection'), 'data-disabled'), '')
  await click(row('zoom-in'))
  await zoom('200%')
  await click(row('zoom-out'))
  await zoom('100%')
  await click(row('zoom-out'))
  await zoom('50%')
  // The strip and the dock beside it stay put whatever the percentage says.
  assert.deepEqual([await box('.st-strip'), await box('.st-dock')], [strip, dock])
  await click(row('zoom-to-100'))
  await there('.ui-menu', 0)
  await zoom('100%')
  await click(zoomButton)
  await click(row('zoom-to-fit'))
  const fitted = await it.until(said, value => value !== '缩放 — 100%', '适合全部内容')
  it.press(await it.centre(zoomButton))
  await there('.ui-menu')
  key('Escape')
  await there('.ui-menu', 0)
  it.page.doubleClick(...await it.centre(zoomButton), { clickCount: 2 })
  await zoom('100%')
  key('Escape')
  const [ax, ay] = await it.place('.hicanvas-new-editor [data-shape-id="shape:a"]')
  it.press([ax + 1, ay + 40])
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.length === 1, '选中一个')
  await click(zoomButton)
  await click(row('zoom-to-selection'))
  await it.until(said, value => value !== '缩放 — 100%', '适合所选')
  report.fitted = fitted

  // The minimap: opened, pressed to go there, shut, and as it was left after a reload.
  assert.equal(await it.count('.st-map'), 0)
  await click(mapButton)
  await there('.st-map canvas')
  await it.until(camera, Boolean, '视角存下')
  const from = JSON.stringify(await it.steady(camera, '视角停稳'))
  const [left, top, width, height] = await it.run(`(r => [r.left, r.top, r.width, r.height])(document.querySelector('.st-map').getBoundingClientRect())`)
  it.press([Math.round(left + width - 12), Math.round(top + height - 12)])
  await it.until(camera, value => value && JSON.stringify(value) !== from, '点小地图跳过去')
  await it.picture('minimap')
  await reloadWith(it, 3)
  await there('.st-map')
  await click(mapButton)
  await there('.st-map', 0)

  // Zooming and moving about the board draw the percentage again and none of the tools.
  move([600, 300])
  await it.run(`window.__drawn = 0
    new MutationObserver(list => { window.__drawn += list.length })
      .observe(document.querySelector('.st-dock'), { subtree: true, childList: true, attributes: true, characterData: true })`)
  const before = await said()
  for (const modifiers of [['control'], []]) {
    it.page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 300, deltaX: 0, deltaY: -120, canScroll: true, modifiers })
  }
  await it.until(said, value => value !== before, '滚轮缩放')
  await it.settle()
  assert.equal(await it.run('window.__drawn'), 0, '缩放和移动画板时工具条不重画')

  key('.', ['meta'])
  await there('.st-dock', 0)
  await there('.st-strip', 0)
  await it.picture('focus-mode')
  await click('.st-exit')
  await there('.st-dock')
  key('v')
  await taken('select')
}

// Every button reached by the keys and named.
async function keysPart(it, report) {
  await it.load()
  const { key, there, taken } = hands(it)
  const focused = () => it.run(`(e => e?.getAttribute('data-testid') ?? e?.tagName ?? null)(document.activeElement)`)
  const moved = async (press, what) => { press(); await it.settle(); return it.until(focused, value => value === what, `焦点到 ${what}`) }
  await moved(() => key('Tab'), 'minimap.toggle-button')
  await moved(() => key('Tab'), 'minimap.zoom-menu-button')
  await moved(() => key('Tab'), 'tools.select')
  const along = []
  for (let at = 0; at < 7; at += 1) {
    along.push(await focused())
    key('Right')
    await it.settle()
  }
  assert.deepEqual(along, ['select', 'asset', 'frame', 'rectangle', 'draw', 'text', 'note'].map(id => `tools.${id}`))
  assert.equal(await focused(), 'tools.select')
  const nameless = await it.run(`[...document.querySelectorAll('.st-root button')].filter(b => !b.getAttribute('aria-label') && !b.textContent.trim()).length`)
  assert.equal(nameless, 0)
  for (let at = 0; at < 3; at += 1) key('Right')
  await it.until(focused, value => value === 'tools.rectangle', '焦点到形状')
  await moved(() => key('Up'), 'tools.more.rectangle')
  await moved(() => key('Right'), 'tools.more.ellipse')
  // ↓ goes to the one under it: four across.
  await moved(() => key('Down'), 'tools.more.star')
  key('Return')
  await there('.st-flyout', 0)
  await taken('star')
  await moved(() => it.run(`document.querySelector('[data-group="shape"] > button').focus()`), 'tools.star')
  await moved(() => key('Up'), 'tools.more.rectangle')
  await moved(() => key('Escape'), 'tools.star')
  await there('.st-flyout', 0)
  // Esc shut what had come up and nothing else: the tool in hand is still the one taken.
  await taken('star')
  await moved(() => it.run(`document.querySelector('${zoomButton}').focus()`), 'minimap.zoom-menu-button')
  key('Return')
  await there('.ui-menu-item', 5)
  key('Escape')
  await there('.ui-menu', 0)
  report.along = along
}

// Where things stand in both themes at three widths, a narrow window, and in English nothing cut off.
async function looksPart(it, report) {
  await it.load()
  const { click, there, move, attribute } = hands(it)
  const rects = () => it.run(`Object.fromEntries(Object.entries({ dock: '.st-dock', strip: '.st-strip', tool: '.st-dock .st-btn', root: '.st-root' })
    .map(([name, selector]) => { const r = document.querySelector(selector).getBoundingClientRect(); return [name, [r.left, r.top, r.width, r.height]] }))`)
  report.places = {}
  for (const theme of ['light', 'dark']) {
    await it.run(`localStorage.setItem('hicanvas:preferences', JSON.stringify({ version: 13, user: { id: 'studio-check', colorScheme: '${theme}' } }))`)
    await reloadWith(it, 3)
    assert.equal(await attribute('.st-root', 'data-canvas-theme'), theme)
    for (const width of [1280, 1440, 1920]) {
      await it.page.resize(width, 800)
      const seen = await it.steady(rects, `${width} 宽摆稳`)
      const { dock: [dx, dy, dw, dh], strip: [sx, sy, sw, sh], tool: [, , tw, th] } = seen
      report.places[`${theme}-${width}`] = seen
      assert.deepEqual([dh, sh, tw, th], [48, 36, 36, 36])
      assert.equal(800 - dy - dh, 12, '工具条离窗口底 12')
      assert.ok(Math.abs(dx + dw / 2 - width / 2) <= 0.5, `工具条居中：${dx + dw / 2}`)
      assert.equal(sx, 12)
      assert.equal(sy + sh / 2, dy + dh / 2, '左下角那条和工具条同一条中线')
      assert.ok(sx + sw < dx, '两条不碰')
      move([600, 300])
      await it.picture(`${theme}-${width}`)
    }
    move(await it.centre(groupButton('shape')))
    await there('.st-flyout')
    await it.picture(`${theme}-shapes`)
    move([600, 300])
    await there('.st-flyout', 0)
    await click(zoomButton)
    await there('.ui-menu-item', 5)
    await it.picture(`${theme}-zoom-menu`)
    it.press([600, 300])
    await there('.ui-menu', 0)
  }
  await it.page.resize(420, 800)
  const { dock: [, dockTop], strip: [, stripTop, , stripHeight] } = await it.steady(rects, '窄窗口摆稳')
  assert.ok(stripTop + stripHeight < dockTop, '窄窗口里左下角那条在工具条上面')
  await it.picture('narrow')
  await it.page.resize(1280, 800)
  await it.page.loadURL(`${it.url}/?conversation=${it.board}&lang=en&ui=studio`)
  await there('.st-dock')
  await it.until(() => it.count('.hicanvas-new-editor-cover'), n => n === 0, '英文打开')
  const cut = () => it.run(`[...document.querySelectorAll('.st-root button, .st-root .ui-menu-item')]
    .map(e => [e, e.textContent || e.getAttribute('aria-label')])
    .filter(([e, said]) => e.scrollWidth > e.clientWidth + 1 || /[\\u3400-\\u9fff]/.test(said + e.getAttribute('aria-label')))
    .map(([, said]) => said)`)
  assert.deepEqual(await cut(), [])
  move(await it.centre(groupButton('pen')))
  await there('.st-flyout')
  assert.deepEqual(await cut(), [])
  await it.picture('english-pens')
  move([600, 300])
  await there('.st-flyout', 0)
  await click(zoomButton)
  await there('.ui-menu-item', 5)
  assert.deepEqual(await cut(), [])
  await it.picture('english-zoom-menu')
}

// Without the switch: none of the studio, neither its parts nor its code or styles.
async function offPart(it, report) {
  await it.load()
  const { there } = hands(it)
  await there('.ui-toolbar')
  assert.equal(await it.count('.st-root'), 0)
  const loaded = await it.run(`performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname)
    .filter(path => /ui\\/studio\\/|ui-tokens-studio|new-editor\\/studio/.test(path))`)
  assert.deepEqual(loaded, [])
  assert.equal(await it.run(`getComputedStyle(document.documentElement).getPropertyValue('--color-ui-studio-paper')`), '')
  report.loaded = loaded
}

export const studioParts = Object.freeze({
  shapes: { steps: shapesPart }, pens: { steps: pensPart }, view: { steps: viewPart }, keys: { steps: keysPart },
  looks: { steps: looksPart }, off: { steps: offPart, query: '' },
})
