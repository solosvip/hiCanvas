import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { cursorName } from './cursor-name.mjs'

// Real mouse and keys on boards of objects with words, and what is read back of them.
const VIEW = { width: 1280, height: 800 }
export const BLANK = [60, 60], SHIFT = { modifiers: 8 }
const para = text => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) })
export const doc = (...lines) => ({ type: 'doc', content: lines.map(para) })
const shape = (shapeType, id, x, y, props, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, ...rest, props })
export const geo = (id, x, y, w, h, props, rest) => shape('geo', id, x, y, { w, h, dash: 'solid', fill: 'solid', font: 'draw', ...props }, rest)
export const text = (x, y, richText, props, id = 'a') => shape('text', id, x, y, { richText, font: 'draw', autoSize: true, ...props })
export const note = (x, y, richText = doc(''), id = 'a', props) => shape('note', id, x, y, { richText, font: 'draw', ...props })
export const arrow = (id, x, y, w, h, props) => shape('arrow', id, x, y, { start: { x: 0, y: 0 }, end: { x: w, y: h }, font: 'draw', ...props })
export const frame = (id, x, y, w, h, name = '') => shape('frame', id, x, y, { w, h, name })
export const group = (id, ...ids) => ({ type: 'group_shapes', ids: ids.map(value => `shape:${value}`), groupId: `shape:${id}` })
export const ALL = 'all', label = richText => ({ richText: doc(richText) })

export function createTypingProbe(target, output) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), send = (...args) => contents.debugger.sendCommand(...args)
  const rows = [], failures = [], state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const short = id => id ? id.replace('shape:', '') : null
  const equal = (actual, expected, message) => { rows.push({ message, actual }); if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push(`${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`) }
  // WebKit's mouse is on whole pixels and drops what is after the point (#622): a reading half a pixel
  // inside an edge went outside it. The nearest whole pixel keeps such a place on its side.
  const whole = ([x, y]) => [Math.round(x), Math.round(y)]
  const mouse = (type, point, extra) => {
    const [x, y] = whole(point)
    return send('Input.dispatchMouseEvent', { type, x, y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }), ...extra })
  }
  const move = async (point, extra) => { await mouse('mouseMoved', point, extra); await flush() }
  const down = async (point, extra) => { await mouse('mousePressed', point, { buttons: 1, ...extra }); await flush() }
  const up = async (point, extra) => { await mouse('mouseReleased', point, extra); last = { x: point[0], y: point[1], time: Date.now() }; await flush() }
  // Two clicks near each other are a double click within 400 ms.
  let last = null
  const apart = async ([x, y] = []) => { if (last && !(Math.hypot(x - last.x, y - last.y) > 60)) await delay(Math.max(0, 430 - (Date.now() - last.time))) }
  const press = async (key, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) { contents.sendInputEvent({ type, keyCode: key, modifiers }); await delay(20) } await flush() }
  const type = async text => { for (const char of text) contents.sendInputEvent({ type: 'char', keyCode: char }); await flush() }
  const click = async (point, extra) => { await apart(point); await move(point, extra); await down(point, extra); await up(point, extra) }
  // Both clicks sent at once: each event has the time it was sent, so they are a double
  // click however long a busy machine then takes over them (#321).
  const double = async place => {
    const point = whole(place)
    await apart(); await move(point)
    for (const clickCount of [1, 2]) for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: point[0], y: point[1], button: 'left', clickCount })
    last = { x: point[0], y: point[1], time: Date.now() }; await flush()
  }
  const camera = async (x, y, z) => { await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${x},y:${y},z:${z}});void 0`); await flush() }
  const cursor = async () => cursorName(await evaluate("getComputedStyle(document.querySelector('#canvas')).cursor"))
  // What the pointer shows over whatever is there.
  const cursorAt = async ([x, y]) => cursorName(await evaluate(`getComputedStyle(document.elementFromPoint(${x},${y})).cursor`))
  const shot = async name => { await delay(60); const { data } = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(output, `${name}.png`), Buffer.from(data, 'base64')) }
  const selection = async () => { const value = await state(); return [value.selectedIds.map(short), short(value.focusedGroupId)] }
  const edits = async () => short((await state()).textEditing?.id)
  const hover = async point => { await move(point); return short((await state()).hoveredId) }
  const tap = async place => {
    const [x, y] = whole(place)
    await apart(); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await flush()
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await flush()
  }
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
  // The letters as they are painted while nothing is edited. In SVG words (an arrow's) WebKit puts
  // a Range's box half a line below the letters (#622): their text element says where each one is.
  const letters = (text, id = 'a', edited = false) => evaluate(`(() => {
    const walker = document.createTreeWalker(document.querySelector('${edited ? '.tiptap' : `[data-shape-id="shape:${id}"]`}'), NodeFilter.SHOW_TEXT)
    for (let node; node = walker.nextNode();) { const at = node.data.indexOf(${JSON.stringify(text)}); if (at < 0) continue
      const svg = node.parentElement.closest('text')
      if (svg) {
        let before = 0; const all = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT)
        for (let other; (other = all.nextNode()) !== node;) before += other.data.length
        const m = svg.getScreenCTM()
        return [...${JSON.stringify(text)}].map((_, i) => { const r = svg.getExtentOfChar(before + at + i)
          const [p, q] = [new DOMPoint(r.x, r.y).matrixTransform(m), new DOMPoint(r.x + r.width, r.y + r.height).matrixTransform(m)]
          return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y)] })
      }
      return [...${JSON.stringify(text)}].map((_, i) => { const range = document.createRange(); range.setStart(node, at + i); range.setEnd(node, at + i + 1); const r = range.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }) }
    return null })()`)
  // Runs the readings and writes them down; what does not match fails them all.
  async function run(name, readings) {
    await load()
    contents.debugger.attach('1.3')
    const painting = setInterval(() => contents.invalidate(), 30)
    try {
      await send('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: 1, mobile: false })
      await readings()
      await writeFile(join(output, `${name}.json`), JSON.stringify(rows, null, 2))
      if (failures.length) throw new Error(`${failures.length} 处不符：\n${failures.join('\n')}`)
      return { readings: rows.length }
    } catch (error) { await writeFile(join(output, `${name}-failure.json`), JSON.stringify({ message: error.message, failures, rows: rows.slice(-12), state: await state() }, null, 2)); await shot(`${name}-failure`); throw error } finally { clearInterval(painting); contents.debugger.detach() }
  }
  return { evaluate, send, rows, failures, state, flush, short, equal, mouse, move, down, up, apart, press, type, click, double, tap, camera, cursor, cursorAt, shot, selection, record, edits, hover, load, all, calm, caret, letters, run }
}
