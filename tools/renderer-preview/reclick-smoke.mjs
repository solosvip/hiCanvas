import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Clicking what is selected, through real mouse and touch events, against readings
// of the isolated legacy at the same places (2026-12-01, J01-J12).
const VIEW = { width: 1280, height: 800 }, BLANK = [60, 60], SHIFT = { modifiers: 8 }
const para = text => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) }), doc = (...lines) => ({ type: 'doc', content: lines.map(para) })
const shape = (shapeType, id, x, y, props, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, ...rest, props })
const geo = (id, x, y, w, h, props, rest) => shape('geo', id, x, y, { w, h, dash: 'solid', fill: 'solid', font: 'draw', ...props }, rest)
const text = (x, y, richText, props) => shape('text', 'a', x, y, { richText, font: 'draw', autoSize: true, ...props })
const note = (x, y, richText = doc('')) => shape('note', 'a', x, y, { richText, font: 'draw' })
const arrow = (id, x, y, w, h, props) => shape('arrow', id, x, y, { start: { x: 0, y: 0 }, end: { x: w, y: h }, font: 'draw', ...props })
const frame = (id, x, y, w, h, name = '') => shape('frame', id, x, y, { w, h, name })
const group = (id, ...ids) => ({ type: 'group_shapes', ids: ids.map(value => `shape:${value}`), groupId: `shape:${id}` })
const ALL = 'all', label = richText => ({ richText: doc(richText) })

// Where the caret is put: [name, what, its text, camera, [[place, caret]...]]. A place
// is a share of a letter, or pixels from the first or last one, or on the screen.
const start = { align: 'start', verticalAlign: 'start', font: 'sans' }, long = doc('A long first line here', 'abc')
const letters = n => [[[0, .25], 0], [[0, .75], 1], [[2, .25], 2], [[2, .75], 3], [[n - 1, .25], n - 1], [[n - 1, .75], n]]
const beside = [[['last', 2], ALL], [['first', -2], ALL], [['first', 5, 'up'], ALL], [['first', 5, 'down'], ALL]]
const carets = [
  ['图形', geo('a', 300, 200, 300, 160, { ...label('Plenty'), ...start }), 'Plenty', 1, [...letters(6), ...beside]],
  ['文字', text(300, 250, doc('Plenty words')), 'Plenty words', 1, [...letters(12).slice(1, 5), [['last', 2], null], [['first', -2], null]]],
  ['便签', note(300, 200, doc('Plenty words')), 'Plenty words', 1, [...letters(12), ...beside]],
  ['箭头', arrow('a', 300, 300, 400, 0, label('Lab els')), 'Lab els', 1, [...letters(7).filter((_, i) => i < 2 || i > 3), ...beside]],
  ['文字两段', text(300, 250, long), 'abc', 1, [[['last', 20], 25], [['last', 100], 25], [['last', -3], 25], [['first', -2], null], [['first', 5, -16], 22]]],
  ['文字定宽', text(300, 250, doc('Word'), { autoSize: false, w: 300 }), 'Word', 1, [[['last', 20], 4], [['last', 150], 4], [['last', -3], 4]]],
  ['文字居中', text(300, 250, long, { textAlign: 'middle' }), 'abc', 1, [[['last', 20], 25], [['first', -20], 22], [['last', -3], 25]]],
  ['文字空行', text(300, 250, doc('One', '', 'Three')), 'Three', 1, [[['first', 10, -32], 3], [['first', 60, -32], 3]]],
  ['图形换行', geo('a', 300, 200, 160, 200, label('Plenty of words go')), 'go', 1, [[['last', 14], ALL], [['first', -14], 14], [['last', -3], 18]]],
  ['图形两段', geo('a', 300, 200, 300, 200, { richText: doc('A long first line', 'abc'), align: 'start' }), 'abc', 1, [[['last', 20], 20], [['last', 100], 20], [['last', -3], 20]]],
  ['便签两段', note(300, 200, doc('A long line', 'abc')), 'abc', 1, [[['last', 14], 14], [['last', 40], 14], [['last', -3], 14]]],
  ['空图形', geo('a', 300, 200, 300, 200), '', 1, [[[450, 300], 0]]], ['空便签', note(300, 200), '', 1, [[[400, 300], 0], [[400, 318], 0]]],
  ['放大', geo('a', 300, 200, 200, 120, label('Plenty')), 'Plenty', 2, [[['first', 4], 0], [['last', -4], 6], [['last', 4], ALL]]],
  ['缩小', geo('a', 300, 200, 400, 240, label('Plenty')), 'Plenty', .5, [[['first', 1], 0], [['last', -2], 6], [['last', 3], ALL]]],
  ['转 90 度', geo('a', 460, 200, 160, 200, label('Plenty'), { rotation: Math.PI / 2 }), null, 1, [[[360, 280], 3], [[360, 262], 2], [[360, 298], 5], [[372, 270], 2], [[385, 280], ALL]]],
  ['转 180 度', geo('a', 460, 360, 160, 160, label('Plenty'), { rotation: Math.PI }), null, 1, [[[360, 280], 5], [[400, 280], 1], [[380, 280], 3]]],
]
// How far from a place on the words a click still goes into them: left, right, up, down.
const reaches = [
  ['空图形', geo('a', 300, 200, 300, 240), [450, 320], 1, [50, 50, 30, 30]], ['空心空图形', geo('a', 300, 200, 300, 240, { fill: 'none' }), [450, 320], 1, [50, 50, 30, 30]],
  ['写了字的图形', geo('a', 300, 200, 300, 240, label('Label')), [450, 320], 1, [50, 50, 30, 30]], ['图形缩小', geo('a', 300, 200, 300, 240, label('Label')), [375, 260], .5, [25, 25, 15, 15]], ['图形放大', geo('a', 300, 200, 300, 240, label('Label')), [600, 440], 2, [100, 100, 61, 61]],
  ['小图形', geo('a', 300, 200, 60, 60), [330, 230], 1, [15, 15, 15, 15]], ['靠左上', geo('a', 300, 200, 300, 240, { ...label('Label'), align: 'start', verticalAlign: 'start' }), [340, 235], 1, [null, 60, null, 26]],
  ['便签', note(300, 200, doc('Note')), [400, 300], 1, [42, 42, 30, 30]], ['空便签', note(300, 200), [400, 300], 1, [50, 50, 30, 30]], ['便签放大', note(300, 200, doc('Note')), [500, 400], 2, [85, 85, 61, 61]],
  ['箭头文字', arrow('a', 300, 300, 400, 0, { ...label('Label'), labelPosition: .25 }), [400, 306], 1, [32, 32, 23, 11]], ['箭头文字放大', arrow('a', 300, 300, 400, 0, { ...label('Label'), labelPosition: .25 }), [500, 406], 2, [64, 64, 41, 29]],
  ['画框名字', frame('a', 300, 250, 300, 160, 'a'), [305, 236], 1, [12, 20, 14, 7]], ['画框长名字', frame('a', 300, 250, 300, 160, 'A frame name'), [320, 236], 1, [27, 63, 14, 9]], ['画框名字放大', frame('a', 300, 250, 300, 160, 'a'), [305, 286], 2, [12, 20, 14, 7]],
]

export async function reclickSmoke(target, output) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), send = (...args) => contents.debugger.sendCommand(...args)
  const rows = [], failures = [], state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const short = id => id ? id.replace('shape:', '') : null
  const equal = (actual, expected, message) => { rows.push({ message, actual }); if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push(`${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`) }
  const mouse = (type, [x, y], extra) => send('Input.dispatchMouseEvent', { type, x, y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }), ...extra })
  const move = async (point, extra) => { await mouse('mouseMoved', point, extra); await flush() }
  const down = async (point, extra) => { await mouse('mousePressed', point, { buttons: 1, ...extra }); await flush() }
  const up = async (point, extra) => { await mouse('mouseReleased', point, extra); last = { x: point[0], y: point[1], time: Date.now() }; await flush() }
  // Two clicks near each other are a double click within 400 ms.
  let last = null
  const apart = async ([x, y] = []) => { if (last && !(Math.hypot(x - last.x, y - last.y) > 60)) await delay(Math.max(0, 430 - (Date.now() - last.time))) }
  const press = async (key, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) { contents.sendInputEvent({ type, keyCode: key, modifiers }); await delay(20) } await flush() }
  const click = async (point, extra) => { await apart(point); await move(point, extra); await down(point, extra); await up(point, extra) }
  const double = async point => { await apart(); for (const clickCount of [1, 2]) { await move(point); await down(point, { clickCount }); await up(point, { clickCount }) } await flush() }
  const camera = async (x, y, z) => { await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${x},y:${y},z:${z}});void 0`); await flush() }
  const cursor = () => evaluate("getComputedStyle(document.querySelector('#canvas')).cursor.replace('auto','default')")
  const shot = async name => { await delay(60); const { data } = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(output, `${name}.png`), Buffer.from(data, 'base64')) }
  const selection = async () => { const value = await state(); return [value.selectedIds.map(short), short(value.focusedGroupId)] }
  const record = async id => (await state()).textShapes.find(item => item.id === `shape:${id}`)
  async function load(...commands) {
    const url = new URL(contents.getURL()); url.search = `?gallery=text-format&edgeScrolling=0&reduceMotion=1&commands=${encodeURIComponent(JSON.stringify(commands))}`
    await target.loadURL(url.href)
    for (const end = Date.now() + 15000; ;) { const value = await state(); if (value?.error) throw new Error(value.error); if (value?.ready) break; if (Date.now() > end) throw new Error('预览未就绪'); await delay(20) }
    await evaluate("document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas){visibility:hidden}'}));document.querySelector('#canvas').focus();void 0"); await flush()
  }
  const all = async () => { await press('a', ['meta']); if (!(await state()).selectedIds.length) throw new Error('没有选中') }
  // Ends editing, with what was edited still selected.
  const calm = async () => { if ((await state()).textEditing) { await press('Escape'); await flush() } }
  // What is selected in the text: the caret's place, or everything.
  const caret = () => evaluate(`(() => {
    const input = document.activeElement
    if (input?.tagName === 'INPUT') return input.selectionStart === 0 && input.selectionEnd === input.value.length ? 'all' : [input.selectionStart, input.selectionEnd]
    const root = document.querySelector('.tiptap'); if (!root) return null
    if (!root.contains(input) && input !== root) return 'no focus'
    const at = getSelection().getRangeAt(0), before = document.createRange(); before.selectNodeContents(root); before.setEnd(at.startContainer, at.startOffset)
    const n = before.toString().length; if (at.collapsed) return n
    return n === 0 && at.toString().length === root.textContent.length ? 'all' : [n, at.toString().length] })()`)
  // The letters as they are painted while nothing is edited.
  const letters = text => evaluate(`(() => {
    const walker = document.createTreeWalker(document.querySelector('[data-shape-id="shape:a"]'), NodeFilter.SHOW_TEXT)
    for (let node; node = walker.nextNode();) { const at = node.data.indexOf(${JSON.stringify(text)}); if (at < 0) continue
      return [...${JSON.stringify(text)}].map((_, i) => { const range = document.createRange(); range.setStart(node, at + i); range.setEnd(node, at + i + 1); const r = range.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }) }
    return null })()`)
  await load()
  contents.debugger.attach('1.3')
  const painting = setInterval(() => contents.invalidate(), 30)
  try {
    await send('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: 1, mobile: false })
    for (const [name, commands, text, z, places] of carets) {
      await load(commands); await camera(0, 0, 1); if (z !== 1) await camera(300 / z - 300, 200 / z - 200, z); await all()
      const boxes = text && await letters(text)
      if (text && !boxes) { failures.push(`${name}：没有画出 ${text}`); continue }
      for (const [place, expected] of places) {
        const [a, b, c = 0] = place, end = a === 'last' ? boxes.at(-1) : a === 'first' ? boxes[0] : null
        const point = end ? [end[a === 'last' ? 2 : 0] + b, c === 'up' ? end[1] - 2 : c === 'down' ? end[3] + 2 : (end[1] + end[3]) / 2 + c] : boxes ? [boxes[a][0] + (boxes[a][2] - boxes[a][0]) * b, (boxes[a][1] + boxes[a][3]) / 2] : place
        await click(point); equal(await caret(), expected, `${name} 光标 ${place}`); if (await evaluate("document.querySelector('[data-entering]') !== null")) failures.push(`${name}：进入时的标记没有收掉`); await calm()
      }
      if (name === '便签') { await click([boxes[4][0], (boxes[0][1] + boxes[0][3]) / 2]); await shot('reclick-caret'); await calm() }
    }
    await load(note(300, 200)); await camera(0, 0, 1); await all(); await press('Enter'); await shot('reclick-empty-enter'); await calm(); await click([400, 318]); await shot('reclick-empty-low'); await calm()
    // The caret is where the button was let go, not where it was pressed.
    await load(geo('a', 300, 200, 300, 160, label('iiiiiiiiiiiiiiii'))); await camera(0, 0, 1); await all()
    { const row = await letters('iiiiiiiiiiiiiiii'), at = [(row[8][0] * 3 + row[8][2]) / 4, (row[8][1] + row[8][3]) / 2]; await apart(); await move(at); await down(at); await up([at[0] + 4, at[1]]); equal(await caret(), Math.abs(at[0] + 4 - row[8][0]) > Math.abs(row[9][0] - at[0] - 4) ? 9 : 8, '光标在松开的地方'); await calm() }
    // Where the board does not begin at the corner of the window.
    await load(geo('a', 300, 200, 300, 160, label('Plenty'))); await evaluate("document.querySelector('#canvas').style.inset='30px 0 0 50px';void 0"); await flush(); await camera(0, 0, 1); await all()
    { const row = await letters('Plenty'); equal([Math.round(row[0][0]) > 440, Math.round(row[0][1]) > 270], [true, true], '画板移开了'); for (const [i, share, expected] of [[0, .25, 0], [2, .75, 3], [5, .75, 6]]) { await click([row[i][0] + (row[i][2] - row[i][0]) * share, (row[i][1] + row[i][3]) / 2]); equal(await caret(), expected, `画板不在左上角 光标 ${i}`); await calm() } }
    for (const [name, commands, [x, y], z, limits] of reaches) {
      await load(commands); await camera(0, 0, 1); if (z !== 1) await camera(300 / z - 300, 200 / z - 200, z); await all()
      for (const extra of [0, 1]) for (const [i, [dx, dy]] of [[-1, 0], [1, 0], [0, -1], [0, 1]].entries()) if (limits[i] !== null) {
        const d = limits[i] + extra, expected = extra ? null : 'a'
        if (!(await state()).selectedIds.length) await all()
        await click([x + dx * d, y + dy * d]); equal(short((await state()).textEditing?.id), expected, `${name} 方向 ${dx},${dy} 距离 ${d}`); await calm()
      }
    }
    await load(text(300, 250, doc('Some longer words'), { size: 'xl' }), geo('b', 300, 400, 160, 120, label('B')), geo('c', 520, 400, 160, 120, label('C'))); await camera(0, 0, 1)
    const edits = async () => short((await state()).textEditing?.id)
    // The first click selects; with Shift or Ctrl nothing is edited; neither with
    // several selected, whose click selects one of them.
    await click([380, 460]); equal([await edits(), ...await selection()], [null, ['b'], 'page:page'], '第一下只选中'); await click([380, 460], { modifiers: 2 }); equal(await edits(), null, '按着 Ctrl'); await press('Escape'); await click([380, 460])
    await click([380, 460], SHIFT); equal([await edits(), ...await selection()], [null, [], 'page:page'], '按着 Shift 取消'); await click([380, 460]); await click([600, 460], SHIFT); equal(await selection(), [['b', 'c'], 'page:page'], '两个')
    await click([380, 460]); equal([await edits(), ...await selection()], [null, ['b'], 'page:page'], '点其中一个只选它'); await click([380, 460]); equal(await edits(), 'b', '再点就写字'); equal(await caret(), 1, '光标'); await calm()
    await apart(); await move([380, 460]); await down([380, 460]); await move([386, 460], { buttons: 1, button: 'left' }); equal((await state()).mode, 'dragging', '移过 4 像素是拖动'); await press('Escape'); await up([386, 460]); equal(await edits(), null, '拖动不写字')
    await click([600, 460]); await press('Enter'); equal([await edits(), await caret()], ['c', ALL], 'Enter 全选'); await calm(); await click(BLANK); await double([600, 460]); equal([await edits(), await caret()], ['c', ALL], '双击全选'); await calm(); await click(BLANK)
    // Fingers as well.
    await send('Emulation.setTouchEmulationEnabled', { enabled: true })
    const tap = async ([x, y]) => { await apart(); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await flush(); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await flush() }
    await tap([380, 460]); equal([await edits(), ...await selection()], [null, ['b'], 'page:page'], '手指第一下'); await tap([380, 460]); equal(await edits(), 'b', '手指再点'); await calm()
    await send('Emulation.setTouchEmulationEnabled', { enabled: false })

    // Groups: one level for every click, hovering shows the object itself.
    await load(geo('a', 300, 200, 120, 100, label('A')), geo('b', 460, 200, 120, 100, label('B')), group('in', 'a', 'b'), geo('c', 660, 200, 120, 100, label('C')), group('out', 'in', 'c')); await camera(0, 0, 1)
    const hover = async point => { await move(point); return short((await state()).hoveredId) }
    equal(await hover([360, 250]), 'out', '没选中时悬停整组'); await click([360, 250]); equal(await selection(), [['out'], 'page:page'], '选中整组'); equal(await hover([520, 250]), 'b', '选中以后悬停里面的'); await shot('reclick-group-hover')
    await click([360, 250]); equal(await selection(), [['in'], 'out'], '进一层'); await click([360, 250]); equal(await selection(), [['a'], 'in'], '再进一层'); equal(await edits(), null, '还没写字'); await click([360, 250]); equal([await edits(), await caret()], ['a', 1], '最后写字'); await shot('reclick-group'); await calm()
    await click(BLANK); await click([720, 250]); await double([720, 250]); equal([await edits(), await caret(), (await selection())[1]], ['c', ALL, 'out'], '双击组里的对象'); await calm(); await click(BLANK); equal(await selection(), [[], 'page:page'], '离开组')
    await click([360, 250]); await apart(); await move([360, 250]); await down([360, 250]); await move([380, 270], { buttons: 1, button: 'left' }); equal([(await state()).mode, ...await selection()], ['dragging', ['out'], 'page:page'], '拖着整组走'); await press('Escape'); await up([380, 270]); await click(BLANK)

    // An arrow by its words.
    await load(arrow('a', 300, 300, 400, 0, label('Lab'))); await camera(0, 0, 1); const lab = [484, 308]
    equal([await hover(lab), await cursor()], ['a', 'default'], '文字上的光标')
    for (const chosen of [false, true]) {
      if (chosen) await click([320, 300])
      await apart(); await move(lab); await down(lab); equal([await selection(), await cursor()], [[['a'], 'page:page'], 'default'], `${chosen} 按住文字`)
      await move([494, 308], { buttons: 1, button: 'left' }); await move([604, 308], { buttons: 1, button: 'left' }); equal([await cursor(), Math.round((await record('a')).props.labelPosition * 1e4) / 1e4], ['grabbing', .8], `${chosen} 沿箭头移动`); if (!chosen) await shot('reclick-label')
      await move([490, 308], { buttons: 1, button: 'left' }); equal((await record('a')).props.labelPosition, .5, `${chosen} 靠近中间`)
      await move([604, 308], { buttons: 1, button: 'left' }); await press('Escape'); await up([604, 308]); equal([(await record('a')).props.labelPosition, await edits()], [.5, null], `${chosen} 取消`); await click(BLANK)
    }
    await apart(); await move(lab); await down(lab); await move([544, 308], { buttons: 1, button: 'left' }); await up([544, 308]); await flush(); equal(Math.round((await record('a')).props.labelPosition * 1e4) / 1e4, .65, '放下')
    await press('z', ['meta']); equal((await record('a')).props.labelPosition, .5, '撤销一步')

    // The handles of a selected object, clicked twice.
    await load(geo('a', 300, 200, 200, 120, label('A')), frame('f', 600, 200, 200, 120, 'F')); await camera(0, 0, 1)
    await click([320, 220]); for (const point of [[500, 320], [500, 260], [300, 260]]) { await double(point); equal([await edits(), await caret()], ['a', ALL], `双击手柄 ${point}`); await calm() }
    await click(BLANK); await click([600, 260]); equal(await selection(), [['f'], 'page:page'], '画框'); await double([800, 260]); equal([await edits(), await caret()], ['f', ALL], '双击空画框的边'); await calm(); await double([800, 320]); equal(await edits(), null, '双击空画框的角'); equal((await record('f')).props.w, 200, '空画框大小不变')
    await writeFile(join(output, 'reclick.json'), JSON.stringify(rows, null, 2))
    if (failures.length) throw new Error(`${failures.length} 处不符：\n${failures.join('\n')}`)
    return { readings: rows.length }
  } catch (error) { await writeFile(join(output, 'reclick-failure.json'), JSON.stringify({ message: error.message, failures, rows: rows.slice(-12), state: await state() }, null, 2)); await shot('reclick-failure'); throw error } finally { clearInterval(painting); contents.debugger.detach() }
}
