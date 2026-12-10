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
import { userInfo } from 'node:os'
import { join } from 'node:path'
import { bgra, pngPixels } from './png-pixels.mjs'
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
// down by themselves, and the key whose keyDown already typed its character.
export const inputState = () => ({ modifiers: new Set(), keys: new Set(), typed: null })

// One Electron input event as the Playwright calls that make it ([device, method, ...arguments]),
// with what is held moved on. Electron says the modifiers on each event; Playwright holds keys, so
// they are pressed before the event and let go after a key or button comes up. Unlike Electron,
// Playwright types a printable key's character on its keyDown, unless Control, Alt or Meta is held:
// the `char` after it then adds nothing, and one on its own is typed as text. Electron's wheel
// deltas point the other way from the page's (deltaY -120 reaches it as 120; tried 2026-12-09).
export function inputSteps(event, state) {
  const steps = [], { type } = event
  const wanted = new Set([...(event.modifiers || []).map(name => modifierNames[name.toLowerCase()]).filter(Boolean), ...state.keys])
  const hold = () => {
    for (const key of [...state.modifiers]) if (!wanted.has(key)) { steps.push(['keyboard', 'up', key]); state.modifiers.delete(key) }
    for (const key of wanted) if (!state.modifiers.has(key) && !state.keys.has(key)) { steps.push(['keyboard', 'down', key]); state.modifiers.add(key) }
  }
  const letGo = () => { for (const key of state.modifiers) steps.push(['keyboard', 'up', key]); state.modifiers.clear() }
  const button = { button: event.button || 'left', clickCount: event.clickCount || 1 }
  if (type === 'mouseMove') { hold(); steps.push(['mouse', 'move', event.x, event.y]) }
  else if (type === 'mouseDown') { hold(); steps.push(['mouse', 'move', event.x, event.y], ['mouse', 'down', button]) }
  else if (type === 'mouseUp') { hold(); steps.push(['mouse', 'move', event.x, event.y], ['mouse', 'up', button]); letGo() }
  else if (type === 'mouseWheel') { hold(); steps.push(['mouse', 'move', event.x, event.y], ['mouse', 'wheel', flip(event.deltaX), flip(event.deltaY)]) }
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
    hold()
    steps.push(['keyboard', type === 'keyDown' ? 'down' : 'up', key])
    if (type === 'keyDown') state.typed = [...key].length === 1 && !['Control', 'Alt', 'Meta'].some(name => wanted.has(name)) ? key : null
    else letGo()
  } else throw new Error(`WebKit 驱动不认识这种输入事件：${type}`)
  return steps
}

// A debugger command's key event as Electron's (#622): its modifiers are bits (Alt 1, Control 2,
// Meta 4, Shift 8). Playwright types a key's own character, so one that Option turns into another
// (å for KeyA) cannot be sent: such a check makes that key in the page instead, and says so.
const modifierBits = [[1, 'alt'], [2, 'control'], [4, 'meta'], [8, 'shift']]
export function debuggerKey({ type, key, code, modifiers = 0 }) {
  if ([...key].length === 1 && /^Key[A-Z]$/.test(code ?? '') && key.toLowerCase() !== code.at(-1).toLowerCase()) {
    throw new Error(`WebKit 按不出打成「${key}」的 ${code}（Option 组出的字之类）：在页面里合成这个键。`)
  }
  const kind = type === 'keyUp' ? 'keyUp' : type === 'char' ? 'char' : 'keyDown'
  return { type: kind, keyCode: key, modifiers: modifierBits.filter(([bit]) => modifiers & bit).map(([, name]) => name) }
}

// Electron's names for the levels of a console message.
const levels = { error: 'error', warning: 'warning', debug: 'debug' }

// The webContents stand-in over a Playwright page. Everything goes through one queue, in the
// order it was asked, as Electron's messages to its page do: an input event is not waited for,
// and one that fails fails whatever is asked next.
export function electronPage(page) {
  const state = inputState(), listeners = { 'console-message': new Set(), 'render-process-gone': new Set() }
  let chain = Promise.resolve(), failed = null, attached = false, completed = null
  const queue = work => {
    const result = chain.then(() => { if (failed) throw failed; return work() })
    chain = result.catch(error => { failed ??= error })
    return result
  }
  const perform = async steps => { for (const [device, method, ...args] of steps) await page[device][method](...args) }
  const emit = (event, ...args) => { for (const listener of listeners[event]) listener(...args) }
  // What the page says, as Electron passes it on. WebKit also writes each answer of 400 or more
  // there ("Failed to load resource: …"), which Chromium keeps to itself: those are left out, as
  // the answers themselves are there to see (session.webRequest.onCompleted).
  page.on('console', message => {
    if (!message.text().startsWith('Failed to load resource: ')) emit('console-message', { level: levels[message.type()] ?? 'info', message: message.text() })
  })
  page.on('pageerror', error => emit('console-message', { level: 'error', message: `Uncaught ${error.name}: ${error.message}` }))
  page.on('crash', () => emit('render-process-gone', {}, { reason: 'crashed' }))
  page.on('response', response => completed?.({ url: response.url(), statusCode: response.status() }))
  // The debugger commands the moved checks send; any other is refused, not left undone.
  const commands = {
    // Not needed: the page Playwright opens has the focus, unlike a hidden Electron window.
    'Emulation.setFocusEmulationEnabled': () => {},
    'Input.dispatchKeyEvent': params => perform(inputSteps(debuggerKey(params), state)),
  }
  return {
    sendInputEvent(event) { const steps = inputSteps(event, state); queue(() => perform(steps)).catch(() => {}) },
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
    loadURL: url => queue(() => page.goto(url)),
    getURL: () => page.url(),
    isDestroyed: () => page.isClosed(),
    // Nothing to paint again: Electron's offscreen window drew only when asked, WebKit's page draws.
    invalidate() {},
    // Nor to focus: the page Playwright opens has the focus already.
    focus() {},
    on(event, listener) { listeners[event].add(listener); return this },
    off(event, listener) { listeners[event].delete(listener); return this },
    session: { webRequest: { onCompleted(listener) { completed = listener } } },
    debugger: {
      attach() { attached = true },
      detach() { attached = false },
      isAttached: () => attached,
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
// pages does with one it could not take (tools/native-coverage.mjs readCoverage).
let pages = 0
function pageRecord(folder, context) {
  if (!folder) return null
  const id = `${process.pid}w${Date.now()}n${++pages}`, loaded = new Set()
  let content = 0
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `started-${id}`), `${process.argv[1]}\n`)
  context.on('response', response => {
    if (response.request().resourceType() !== 'script' || response.status() >= 400) return
    if (ownScript(response.url())) loaded.add(response.url())
    else if (contentScript(response.url())) content++
  })
  return () => writeFileSync(join(folder, `page-${id}-${Date.now()}.json`), JSON.stringify({ scripts: [], lost: [...loaded], failures: [], content }))
}

// Playwright's WebKit, from its cache (see the top).
export async function launchWebKit() {
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= browserCache()
  const { webkit } = await import('playwright-core')
  return webkit.launch()
}

// A page of its own on `browser` (its own storage, as each Electron window had its own partition),
// `width` by `height` at one pixel per point. `close` ends it and writes the record when the check
// is recorded.
export async function newWebKitPage(browser, { width = 1200, height = 800, record = process.env.HICANVAS_NATIVE_COVERAGE } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true })
  try {
    const written = pageRecord(record, context), page = await context.newPage()
    const close = async () => { await context.close(); written?.() }
    return { context, playwright: page, page: electronPage(page), close }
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
