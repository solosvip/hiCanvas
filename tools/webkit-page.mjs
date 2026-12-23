// Check pages in WebKit (#618, ADR 0025): the app ships in the system's WebKit, so a check that
// looks at a page opens it in Playwright's WebKit, here and on the cloud's Linux. What it hands a
// check stands in for the Electron window's webContents the steps were written against
// (sendInputEvent, insertText, executeJavaScript, capturePage, loadURL), so that they move over
// unchanged; `playwright` is the page itself, for what a window check does around them.
//
// The browser is Playwright's own, kept in its default cache: `npx playwright-core install webkit`
// (on Linux with --with-deps). The test sandbox moves HOME away, so the cache is found from the
// account's real home; nothing else of it is read.
import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { extname, basename, join } from 'node:path'
import { bgra, pngPixels } from './png-pixels.mjs'
import { layoutTimeline } from './webkit-layouts.mjs'
import { contentScript, ownScript } from './renderer-preview/page-scripts.mjs'

export function browserCache({ platform = process.platform, home = userInfo().homedir, env = process.env } = {}) {
  if (platform === 'darwin') return join(home, 'Library/Caches/ms-playwright')
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(home, 'AppData/Local'), 'ms-playwright')
  return join(env.XDG_CACHE_HOME || join(home, '.cache'), 'ms-playwright')
}

// Electron's names for keys (its accelerators) as Playwright's; a single character stays itself.
const keyNames = {
  Return: 'Enter', Esc: 'Escape', Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight', Space: ' ', Plus: '+',
  Command: 'Meta', Cmd: 'Meta', Ctrl: 'Control', Option: 'Alt',
}
const modifierNames = { shift: 'Shift', control: 'Control', ctrl: 'Control', alt: 'Alt', option: 'Alt', meta: 'Meta', command: 'Meta', cmd: 'Meta' }
const modifierKeys = new Set(Object.values(modifierNames))
export const keyName = keyCode => keyNames[keyCode] ?? keyCode
const flip = delta => delta ? -delta : 0

// What is held between events: modifiers pressed for an event's `modifiers`, modifier keys sent
// down by themselves, other keys sent down and not yet up, the key whose keyDown already typed
// its character, and where the mouse is.
export const inputState = () => ({ modifiers: new Set(), keys: new Set(), down: new Set(), typed: null, at: null })

// One Electron input event as the Playwright calls that make it ([device, method, ...arguments]),
// with what is held moved on. Electron says the modifiers on each event; Playwright holds keys, so
// they are pressed before the event and let go after a key or button comes up. Unlike Electron,
// Playwright types a printable key's character on its keyDown, unless Control, Alt or Meta is held:
// the `char` after it then adds nothing, and one on its own is typed as text. Electron's wheel
// deltas point the other way from the page's (deltaY -120 reaches it as 120; tried 2026-12-09).
export function inputSteps(event, state) {
  const steps = [], { type } = event
  // Electron also takes "a key held down" (isAutoRepeat) among an event's modifiers.
  if (event.modifiers?.some(name => name.toLowerCase() === 'isautorepeat')) event = { ...event, isAutoRepeat: true }
  const wanted = new Set([...(event.modifiers || []).map(name => modifierNames[name.toLowerCase()]).filter(Boolean), ...state.keys])
  const hold = () => {
    for (const key of [...state.modifiers]) if (!wanted.has(key)) { steps.push(['keyboard', 'up', key]); state.modifiers.delete(key) }
    for (const key of wanted) if (!state.modifiers.has(key) && !state.keys.has(key)) { steps.push(['keyboard', 'down', key]); state.modifiers.add(key) }
  }
  const letGo = () => { for (const key of state.modifiers) steps.push(['keyboard', 'up', key]); state.modifiers.clear() }
  const button = { button: event.button || 'left', clickCount: event.clickCount || 1 }
  // Playwright presses and lets go where the mouse is, so it goes there first. A release where the
  // mouse already is goes without: that move would reach the page, where Electron sends none (#622;
  // an arrow tool let go of after Escape showed its places again). A press keeps its move: on a Mac,
  // WebKit pressed without one missed what was under the mouse, every time (snapping, picking an
  // arrow, a double click in a group; tried 2026-12-10), though not on Linux.
  const to = always => {
    if (always || state.at?.x !== event.x || state.at?.y !== event.y) steps.push(['mouse', 'move', event.x, event.y])
    state.at = { x: event.x, y: event.y }
  }
  if (type === 'mouseMove') { hold(); to(true) }
  else if (type === 'mouseDown') { hold(); to(true); steps.push(['mouse', 'down', button]) }
  else if (type === 'mouseUp') { hold(); to(); steps.push(['mouse', 'up', button]); letGo() }
  else if (type === 'mouseWheel') { hold(); to(true); steps.push(['mouse', 'wheel', flip(event.deltaX), flip(event.deltaY)]) }
  else if (type === 'keyDown' || type === 'keyUp' || type === 'char') {
    const key = keyName(event.keyCode)
    if (typeof key !== 'string' || !key) throw new Error(`按键事件没有 keyCode：${JSON.stringify(event)}`)
    if (type === 'char') {
      if (state.typed !== key) steps.push(['keyboard', 'insertText', key])
      state.typed = null
      return steps
    }
    if (modifierKeys.has(key)) {
      if (type === 'keyDown') { state.keys.add(key); state.modifiers.delete(key) } else { state.keys.delete(key); wanted.delete(key) }
      hold()
      steps.push(['keyboard', type === 'keyDown' ? 'down' : 'up', key])
      return steps
    }
    // ⌘C, ⌘X and ⌘V (⌘ alone: with Shift, Option or Control they are none) Playwright sends to WebKit
    // with its Mac editing commands (copy:, cut:, paste:), which WebKit carries out on a pasteboard: the
    // account's real one, for all a check can tell. A check never presses them; it makes the clipboard
    // event in the page instead (#622).
    const commandOnly = wanted.has('Meta') && !['Shift', 'Alt', 'Control'].some(name => wanted.has(name))
    if (type === 'keyDown' && commandOnly && ['c', 'x', 'v'].includes(key.toLowerCase())) {
      throw new Error(`WebKit 会把 ⌘${key.toUpperCase()} 当系统剪贴板命令执行，可能碰到真的剪贴板：在页面里合成剪贴板事件。`)
    }
    hold()
    // A keyDown again before its keyUp is a fresh press to Electron, unless it says it repeats;
    // Playwright would send it as the key held down (repeat), so the key comes up first.
    if (type === 'keyDown' && state.down.has(key) && !event.isAutoRepeat) steps.push(['keyboard', 'up', key])
    steps.push(['keyboard', type === 'keyDown' ? 'down' : 'up', key])
    if (type === 'keyDown') {
      state.down.add(key)
      // Enter types its line break on its keyDown with any modifiers: the '\r' after it is part of it.
      state.typed = key === 'Enter' ? '\r' : [...key].length === 1 && !['Control', 'Alt', 'Meta'].some(name => wanted.has(name)) ? key : null
    } else {
      state.down.delete(key)
      letGo()
    }
  } else throw new Error(`WebKit 驱动不认识这种输入事件：${type}`)
  return steps
}

// A debugger command's key event as Electron's (#622): its modifiers are bits (Alt 1, Control 2,
// Meta 4, Shift 8). Playwright types a key's own character, so one that Option turns into another
// (å for KeyA) cannot be sent: such a check makes that key in the page instead, and says so.
const modifierBits = [[1, 'alt'], [2, 'control'], [4, 'meta'], [8, 'shift']]
export function debuggerKey({ type, key, code, modifiers = 0, autoRepeat = false }) {
  if ([...key].length === 1 && /^Key[A-Z]$/.test(code ?? '') && key.toLowerCase() !== code.at(-1).toLowerCase()) {
    throw new Error(`WebKit 按不出打成「${key}」的 ${code}（Option 组出的字之类）：在页面里合成这个键。`)
  }
  const kind = type === 'keyUp' ? 'keyUp' : type === 'char' ? 'char' : 'keyDown'
  const names = modifierBits.filter(([bit]) => modifiers & bit).map(([, name]) => name)
  return { type: kind, keyCode: key, modifiers: names, ...autoRepeat && { isAutoRepeat: true } }
}

// A debugger command's mouse event as Electron's (#622). Its wheel deltas point the way the page's
// do, so they are turned round once here for inputSteps to turn back. A pen's pressure Playwright
// cannot send: such a check makes the pen's events in the page instead.
const mouseTypes = { mouseMoved: 'mouseMove', mousePressed: 'mouseDown', mouseReleased: 'mouseUp', mouseWheel: 'mouseWheel' }
export function debuggerMouse({ type, x, y, button, clickCount, modifiers = 0, deltaX = 0, deltaY = 0, pointerType = 'mouse' }) {
  if (pointerType !== 'mouse') throw new Error(`WebKit 发不出 ${pointerType} 的指针事件：在页面里合成。`)
  if (!mouseTypes[type]) throw new Error(`WebKit 驱动不认识这种鼠标事件：${type}`)
  return {
    type: mouseTypes[type], x, y, ...button && button !== 'none' && { button }, ...clickCount && { clickCount },
    modifiers: modifierBits.filter(([bit]) => modifiers & bit).map(([, name]) => name), deltaX: -deltaX, deltaY: -deltaY,
  }
}

// What some debugger commands need and Playwright does not offer (#622): another pixel ratio on an
// open page, and touch turned on and off. Playwright runs in this process, so the objects behind a
// page can be reached through its connection. They are
// not Playwright's published interface (playwright-core is pinned in package.json): they are
// reached here only, and a Playwright that has changed them is said plainly.
export function pageInside(page) {
  const inside = page._connection?.toImpl?.(page), delegate = inside?.delegate, options = inside?.browserContext?._options
  if (!delegate?._session?.send || typeof delegate._updateViewport !== 'function' || !options) {
    throw new Error('playwright-core 的内部写法变了：照新版改 tools/webkit-page.mjs 的 pageInside。')
  }
  return { delegate, options }
}

// A key pressed and let go that types nothing (#716), as Electron's rawKeyDown without a `char`:
// the page hears keydown and keyup, and no character or line break goes into a field. The old
// interface's readings were taken so. Playwright types a key's character with it, so this one goes
// to the inspector protocol beneath it, as pageInside reaches it. Of the debugger's modifier bits
// only Shift (8) can be here: with Control, Alt or Meta a key types nothing anyway.
export async function quietKey(page, { key, code, modifiers = 0, vk = 0 }) {
  const session = pageInside(page).delegate.rawKeyboard?._pageProxySession
  if (!session?.send) throw new Error('playwright-core 的内部写法变了：照新版改 tools/webkit-page.mjs 的 quietKey。')
  const event = { key, code, windowsVirtualKeyCode: vk, modifiers: modifiers & 8 ? 1 : 0 }
  await session.send('Input.dispatchKeyEvent', { ...event, type: 'keyDown' })
  await session.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
}

// One finger that only taps (#622: the checks keep taps; fingers that drag or hold and several at
// once were taken out of them, as Playwright's WebKit has nothing else). It touches on touchEnd.
function fingerTaps(page) {
  let down = null
  return ({ type, touchPoints = [] }) => {
    if (type === 'touchStart' && touchPoints.length === 1 && !down) { down = touchPoints[0]; return }
    if (type === 'touchEnd' && down) { const { x, y } = down; down = null; return page.touchscreen.tap(x, y) }
    down = null
    throw new Error(`WebKit 的手指只会点一下（${type}，${touchPoints.length} 个触点）：拖动、按住和几个手指在 #622 里拿掉了。`)
  }
}

// An input method's composing (#622): Playwright's WebKit has none, so the words being composed are
// put in the page as one does it: composition events on what has the focus, and the words typed with
// execCommand (so the editor sees its input) over what was composed so far; `done` ends it with them.
// Keys pressed meanwhile reach the page as the input method's (keyComposed). A real input method is
// checked in the real shell (#623).
export const composeScript = (text, done) => `(() => {
  const target = document.activeElement, composed = window.__webkitComposed ?? 0, words = ${JSON.stringify(text)}
  const fire = (type, data) => target.dispatchEvent(new CompositionEvent(type, { bubbles: true, cancelable: true, data }))
  if (!window.__webkitComposing) { window.__webkitComposing = true; fire('compositionstart', '') }
  if (!${done}) fire('compositionupdate', words)
  if (typeof target.setSelectionRange === 'function') target.setSelectionRange(target.selectionStart - composed, target.selectionStart)
  else for (let i = 0; i < composed; i++) getSelection().modify('extend', 'backward', 'character')
  document.execCommand('insertText', false, words)
  window.__webkitComposed = ${done} ? 0 : words.length
  if (${done}) { window.__webkitComposing = false; fire('compositionend', words) }
})()`
export const keyComposed = ({ type, keyCode }) => `(() => {
  const name = ${JSON.stringify(type === 'keyDown' ? 'keydown' : 'keyup')}, key = ${JSON.stringify(keyName(keyCode))}
  const event = new KeyboardEvent(name, { key, isComposing: true, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'keyCode', { value: 229 }); Object.defineProperty(event, 'which', { value: 229 })
  document.activeElement.dispatchEvent(event)
})()`

// Files dragged into the page (#622): Playwright's WebKit drags only what is in the page, so the
// debugger command's files are put in a DataTransfer there and its drag events sent to what is under
// the point, as Chromium's real ones reach it (dragenter, dragover, drop; dragCancel lets go). They are
// the page's own events (not trusted); a real drag from the Finder is checked in the real shell
// (#623). Each file's type is the one Chromium gives its name.
const fileTypes = {
  '.png': 'image/png', '.apng': 'image/apng', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.txt': 'text/plain',
}
export const fileType = path => fileTypes[extname(path).toLowerCase()] ?? ''
const dragTypes = { dragEnter: 'dragenter', dragOver: 'dragover', drop: 'drop', dragCancel: 'dragleave' }
export function dragScript({ type, x, y, files = [], items = [] }) {
  if (!dragTypes[type]) throw new Error(`WebKit 驱动不认识这种拖放事件：${type}`)
  return `(() => {
  const files = ${JSON.stringify(files)}, items = ${JSON.stringify(items)}
  let data = window.__webkitDrag
  if (!data) {
    data = window.__webkitDrag = new DataTransfer()
    for (const { name, type, base64 } of files) data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, { type }))
    for (const { mimeType, data: text } of items) data.setData(mimeType, text)
  }
  const target = document.elementFromPoint(${x}, ${y}) ?? document.body
  const init = { bubbles: true, cancelable: true, composed: true, clientX: ${x}, clientY: ${y}, dataTransfer: data }
  target.dispatchEvent(new DragEvent(${JSON.stringify(dragTypes[type])}, init))
  if (${JSON.stringify(type)} === 'drop' || ${JSON.stringify(type)} === 'dragCancel') delete window.__webkitDrag
})()`
}

// Whether `text` is WebKit's word for a read of the app's own under /api/ at `origin` (the page being
// left; none when no page is) that leaving the page cut short (#622).
export function cutShort(text, origin) {
  const [, address] = /^Fetch API cannot load (\S+) due to access control checks\.?$/.exec(text) ?? []
  if (!origin || !address) return false
  try { const url = new URL(address); return url.origin === origin && url.pathname.startsWith('/api/') } catch { return false }
}

// Electron's names for the levels of a console message.
const levels = { error: 'error', warning: 'warning', debug: 'debug' }

// The webContents stand-in over a Playwright page. Everything goes through one queue, in the
// order it was asked, as Electron's messages to its page do: an input event is not waited for,
// and one that fails fails whatever is asked next.
export function electronPage(page) {
  const state = inputState()
  // will-redirect is heard of and never told: the page's own goings are asked at will-navigate first,
  // and one a listener lets go is not followed through its redirects.
  const listeners = { 'console-message': new Set(), 'render-process-gone': new Set(), 'will-navigate': new Set(), 'will-redirect': new Set(),
    'before-input-event': new Set() }
  const messages = new Set(), choosers = new Map()
  let chooserIds = 0, scripts = 0, timeline = null
  const layouts = () => (timeline ??= layoutTimeline(pageInside(page).delegate._session, page))
  let chain = Promise.resolve(), failed = null, attached = false, completed = null, composing = false, loading = false, routed = false
  const queue = work => {
    const result = chain.then(() => { if (failed) throw failed; return work() })
    chain = result.catch(error => { failed ??= error })
    return result
  }
  const call = ([device, method, ...args]) => page[device][method](...args)
  const perform = async steps => { for (const step of steps) await call(step) }
  const emit = (event, ...args) => { for (const listener of listeners[event]) listener(...args) }
  // What the page says, as Electron passes it on. WebKit also writes each answer of 400 or more
  // there ("Failed to load resource: …"), which Chromium keeps to itself: those are left out, as
  // the answers themselves are there to see (session.webRequest.onCompleted).
  // WebKit also writes a read of the app's own (/api/) that leaving the page cut short as an error
  // ("Fetch API cannot load … due to access control checks"), where Chromium says nothing; the app
  // takes the failure itself (side-state.js). Only that one is left out: while the main frame is going
  // to another page (from its request to its load), same origin as the page being left, under /api/.
  // A going stopped on its way (will-navigate prevented it, say) leaves the page where it was.
  let leaving = null
  const going = request => request.isNavigationRequest() && request.frame() === page.mainFrame()
  page.on('request', request => { if (going(request)) leaving = new URL(page.url()).origin })
  page.on('requestfailed', request => { if (going(request)) leaving = null })
  page.on('load', () => { leaving = null })
  page.on('console', message => {
    const text = message.text()
    if (text.startsWith('Failed to load resource: ') || cutShort(text, leaving)) return
    emit('console-message', { level: levels[message.type()] ?? 'info', message: text })
  })
  // It may say that one as an error nothing caught, which Playwright splits at its first colon.
  page.on('pageerror', error => {
    if (cutShort(`${error.name}:${error.message}`, leaving)) return
    emit('console-message', { level: 'error', message: `Uncaught ${error.name}: ${error.message}` })
  })
  page.on('crash', () => emit('render-process-gone', {}, { reason: 'crashed' }))
  page.on('response', response => completed?.({ url: response.url(), statusCode: response.status() }))
  // The page going to another address by itself (a link, location), as Electron's will-navigate: a
  // listener that prevents it stops it there. loadURL's own are not asked about.
  const navigating = route => {
    const request = route.request()
    if (loading || !request.isNavigationRequest() || request.frame() !== page.mainFrame()) return route.fallback()
    let prevented = false
    emit('will-navigate', { preventDefault() { prevented = true } }, request.url())
    return prevented ? route.abort() : route.fallback()
  }
  // The debugger commands the moved checks send; any other is refused, not left undone.
  const opened = page.viewportSize()
  const scale = async ({ width, height, deviceScaleFactor = 1 }) => {
    pageInside(page).options.deviceScaleFactor = deviceScaleFactor
    await page.setViewportSize({ width, height })
  }
  const touch = async enabled => {
    const { delegate, options } = pageInside(page)
    options.hasTouch = enabled
    await delegate._session.send('Page.setTouchEmulationEnabled', { enabled })
  }
  // What the debugger tells its listeners ('message'), as Electron's debugger does.
  const message = (method, params) => { for (const listener of messages) listener({}, method, params) }
  // A file chooser the page opens, held under a number that stands in for its input's node.
  const chosen = chooser => {
    const id = ++chooserIds
    choosers.set(id, chooser)
    message('Page.fileChooserOpened', { mode: chooser.isMultiple() ? 'selectMultiple' : 'selectSingle', backendNodeId: id })
  }
  const commands = {
    // Not needed: the page Playwright opens has the focus, unlike a hidden Electron window.
    'Emulation.setFocusEmulationEnabled': () => {},
    // Nor these: Playwright follows the page and says what it does without being asked.
    'Page.enable': () => {},
    // Runs before the page's own scripts in every page loaded after it; with runImmediately in this one too.
    'Page.addScriptToEvaluateOnNewDocument': async ({ source, runImmediately }) => {
      await page.addInitScript(source)
      if (runImmediately) await page.evaluate(source)
      return { identifier: String(++scripts) }
    },
    // File choosers the page opens are held, not shown, and told to the debugger's listeners.
    'Page.setInterceptFileChooserDialog': ({ enabled }) => { page.off('filechooser', chosen); if (enabled) page.on('filechooser', chosen) },
    'DOM.setFileInputFiles': ({ files, backendNodeId }) => {
      const chooser = choosers.get(backendNodeId)
      if (!chooser) throw new Error(`没有这个文件选择框：${backendNodeId}`)
      choosers.delete(backendNodeId)
      return chooser.setFiles(files)
    },
    'Input.dispatchDragEvent': async ({ type, x, y, data = {} }) => {
      const file = async path => ({ name: basename(path), type: fileType(path), base64: (await readFile(path)).toString('base64') })
      const files = await Promise.all((data.files ?? []).map(file))
      return page.evaluate(dragScript({ type, x, y, files, items: data.items }))
    },
    'Input.dispatchKeyEvent': params => perform(inputSteps(debuggerKey(params), state)),
    'Input.dispatchMouseEvent': params => perform(inputSteps(debuggerMouse(params), state)),
    'Input.imeSetComposition': ({ text }) => { composing = true; return page.evaluate(composeScript(text, false)) },
    // Text typed while words are composed ends the composing with it, as Chromium does.
    'Input.insertText': ({ text }) => {
      if (!composing) return page.keyboard.insertText(text)
      composing = false
      return page.evaluate(composeScript(text, true))
    },
    'Input.dispatchTouchEvent': fingerTaps(page),
    'Emulation.setTouchEmulationEnabled': ({ enabled }) => touch(Boolean(enabled)),
    'Emulation.setDeviceMetricsOverride': scale,
    'Emulation.clearDeviceMetricsOverride': () => scale(opened),
    'Page.captureScreenshot': async () => ({ data: (await page.screenshot({ type: 'png' })).toString('base64') }),
    // Layouts, counted from the inspector's timeline as Chromium counts them (webkit-layouts.mjs).
    'Performance.enable': () => layouts().start(),
    'Performance.disable': () => layouts().stop(),
    'Performance.getMetrics': () => layouts().metrics(),
  }
  // Electron's before-input-event: a key event a listener prevents does not reach the page.
  const prevented = event => {
    if (!listeners['before-input-event'].size || !/^key(Down|Up)$/.test(event.type)) return false
    const held = new Set([...(event.modifiers || []).map(name => name.toLowerCase()), ...[...state.keys].map(name => name.toLowerCase())])
    const input = {
      type: event.type, key: keyName(event.keyCode), isAutoRepeat: Boolean(event.isAutoRepeat) || held.has('isautorepeat'),
      shift: held.has('shift'), control: held.has('control') || held.has('ctrl'), alt: held.has('alt') || held.has('option'),
      meta: held.has('meta') || held.has('command') || held.has('cmd'),
    }
    let stopped = false
    emit('before-input-event', { preventDefault() { stopped = true } }, input)
    return stopped
  }
  return {
    sendInputEvent(event) {
      if (prevented(event)) return
      if (composing && /^key|^char$/.test(event.type)) {
        if (event.type !== 'char') queue(() => page.evaluate(keyComposed(event))).catch(() => {})
        return
      }
      const steps = inputSteps(event, state); queue(() => perform(steps)).catch(() => {})
    },
    // Not Electron's: mouse events, the modifiers of all the same, sent at once. The app tells some things by the
    // time between two events (two presses within 400 ms are a double click: engine/interaction/click-count.js),
    // and sent as the others are, each once the last is answered, they came further apart the busier the machine
    // was (#852). Never two moves in a row: WebKit makes one of them.
    sendTogether(events) {
      const steps = events.flatMap(event => inputSteps(event, state)), mouse = ([device]) => device === 'mouse'
      const from = steps.findIndex(mouse), to = steps.findLastIndex(mouse) + 1
      return queue(async () => {
        await perform(steps.slice(0, from))
        await Promise.all(steps.slice(from, to).filter(mouse).map(call))
        await perform(steps.slice(to))
      })
    },
    // A double click so. Its second press says it is click `clickCount`: 2 as the system says of a person's, 1 to
    // leave the counting to the app alone. With `hold` it stays down, for a drag.
    doubleClick(x, y, { modifiers = [], clickCount = 1, hold = false } = {}) {
      const click = count => ['mouseDown', 'mouseUp'].map(type => ({ type, x, y, clickCount: count, modifiers }))
      return this.sendTogether([...click(1), ...click(clickCount)].slice(0, hold ? 3 : 4))
    },
    insertText: text => queue(() => page.keyboard.insertText(text)),
    executeJavaScript: script => queue(() => page.evaluate(script)),
    // A picture of the page or of `rect` (x, y, width, height). Its PNG's bytes are the same exactly
    // when the pixels are; its bitmap is in Electron's order (blue, green, red, alpha).
    capturePage: rect => queue(async () => {
      const png = await page.screenshot({ type: 'png', ...rect && { clip: rect } })
      let pixels = null
      const read = () => (pixels ??= pngPixels(png))
      return { toPNG: () => png, toBitmap: () => bgra(read()), getSize: () => ({ width: read().width, height: read().height }) }
    }),
    loadURL: url => queue(async () => {
      composing = false; loading = true
      try { return await page.goto(url) } finally { loading = false }
    }),
    getURL: () => page.url(),
    isDestroyed: () => page.isClosed(),
    // Nothing to paint again: Electron's offscreen window drew only when asked, WebKit's page draws.
    invalidate() {},
    // Nor to focus: the page Playwright opens has the focus already.
    focus() {},
    on(event, listener) {
      if (event === 'will-navigate' && !routed) { routed = true; queue(() => page.route(() => true, navigating)).catch(() => {}) }
      listeners[event].add(listener); return this
    },
    off(event, listener) { listeners[event].delete(listener); return this },
    removeListener(event, listener) { return this.off(event, listener) },
    // A window the page opens (window.open, a link to a new one), as Electron's: `handler` is told
    // its address and one it does not allow is shut. One opened with noopener (a link with target
    // _blank) asks for its address before WebKit has made its window, so before the page hears of
    // it: such an ask (one to go somewhere, of a frame that is not there yet) is the next window's.
    setWindowOpenHandler(handler) {
      const early = []
      page.context().on('request', request => {
        if (!request.isNavigationRequest()) return
        try { request.frame() } catch { early.push(request.url()) }
      })
      page.on('popup', async popup => {
        const url = early.shift() ?? (await popup.waitForEvent('request', { timeout: 2000 }).catch(() => null))?.url() ?? popup.url()
        if (handler({ url }).action !== 'allow') await popup.close()
      })
    },
    session: { webRequest: { onCompleted(listener) { completed = listener } } },
    debugger: {
      attach() { attached = true },
      detach() { attached = false },
      isAttached: () => attached,
      on(event, listener) { if (event !== 'message') throw new Error(`WebKit 驱动的调试器没有 ${event} 事件。`); messages.add(listener); return this },
      removeListener(_event, listener) { messages.delete(listener); return this },
      sendCommand: (method, params = {}) => queue(() => {
        if (!commands[method]) throw new Error(`WebKit 驱动还没换算调试命令 ${method}。`)
        return commands[method](params)
      }),
    },
    // Settles once everything asked so far is done.
    settled: () => queue(() => {}),
  }
}

// Which of the project's scripts the page loaded, for choosing checks by the change (#322): WebKit
// cannot say which lines ran, so each counts as run as a whole, as the recorder of Electron's
// pages does with one it could not take (tools/native-coverage.mjs readCoverage). Written once its
// context closes, however that comes: its own close or the whole browser's, which closes each
// context before it is done; a check that closed only the browser left none.
let pages = 0
export function pageRecord(folder, context) {
  if (!folder) return
  const id = `${process.pid}w${Date.now()}n${++pages}`, loaded = new Set()
  let content = 0
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `started-${id}`), `${process.argv[1]}\n`)
  context.on('response', response => {
    if (response.request().resourceType() !== 'script' || response.status() >= 400) return
    if (ownScript(response.url())) loaded.add(response.url())
    else if (contentScript(response.url())) content++
  })
  context.once('close', () => {
    const record = { scripts: [], lost: [...loaded], failures: [], content }
    writeFileSync(join(folder, `page-${id}-${Date.now()}.json`), JSON.stringify(record))
  })
}

// Playwright's WebKit, from its cache (see the top).
export async function launchWebKit() {
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= browserCache()
  const { webkit } = await import('playwright-core')
  return webkit.launch()
}

// A page of its own on `browser` (its own storage, as each Electron window had its own partition),
// `width` by `height` at one pixel per point. `close` ends it; the record, when the check is
// recorded, is written as it closes.
export async function newWebKitPage(browser, { width = 1200, height = 800, locale, record = process.env.HICANVAS_NATIVE_COVERAGE } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true, locale })
  try {
    pageRecord(record, context)
    const page = await context.newPage()
    return { context, playwright: page, page: electronPage(page), close: () => context.close() }
  } catch (error) { await context.close(); throw error }
}

// A browser with one such page, of the size of the Electron windows the host check was written
// for (1200 by 800). `close` ends both.
export async function openWebKit(options) {
  const browser = await launchWebKit()
  try {
    const opened = await newWebKitPage(browser, options)
    return { ...opened, browser, close: async () => { try { await opened.close() } finally { await browser.close() } } }
  } catch (error) { await browser.close(); throw error }
}
