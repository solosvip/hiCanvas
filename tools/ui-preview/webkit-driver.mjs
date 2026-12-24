// A window of the interface driven the way a person would drive it (#437): the few things a
// scenario asks of it (run, wait, mouse, click, doubleClick, key, cdp, refused, close), over a page of
// Playwright's WebKit (tools/webkit-page.mjs). Pointer and keys go in through its input protocol,
// so hover, focus rings, hints and menus behave as they do for real. Its debugger commands are the
// ones webkit-page.mjs turns into Playwright's, and these for a frame of its own: Chromium, which
// the steps were written against, gives a frame of another origin a session of its own and input
// straight into it; Playwright's WebKit has none, so a frame is a session here and its input goes
// in at the page's point over the frame's (through the page above it, as a person's pointer does).
// The page may only load from `base` (and, with `pages`, the isolated content host on its own
// loopback port under *.localhost, where generated pages are shown); anything else is refused and
// listed.
import { newWebKitPage, quietKey } from '../webkit-page.mjs'
import { askOutside } from '../webkit-requests.mjs'

const wait = ms => new Promise(done => setTimeout(done, ms))

// Where a request may go, as the source of a regular expression: to the page's own service, or with `pages` to the content host.
const insideOf = (base, pages) => {
  const service = `(?:http|ws)${RegExp.escape(base.replace(/^http/, ''))}`
  return [service, 'data:', 'blob:', ...pages ? ['(?:http|ws)://[a-z0-9-]+\\.localhost:\\d+/'] : []].join('|')
}
export const allowed = (url, base, pages) => new RegExp(`^(?:${insideOf(base, pages)})`).test(url)

// The frames of `page` (Playwright's) as Chromium's targets, each named once by a number of its own.
export function frameTargets(page) {
  const ids = new WeakMap(), frames = new Map()
  let count = 0
  const idOf = frame => { if (!ids.has(frame)) { ids.set(frame, `frame-${++count}`); frames.set(ids.get(frame), frame) } return ids.get(frame) }
  return {
    list: () => page.frames().filter(frame => frame !== page.mainFrame()).map(frame => ({ targetId: idOf(frame), type: 'iframe', url: frame.url() })),
    find: id => {
      const frame = frames.get(id)
      if (!frame || frame.isDetached()) throw new Error(`没有这个框（或已经没了）：${id}`)
      return frame
    },
  }
}

// Where a point in a frame (its own CSS pixels) is on the page: from the frame element's content box,
// at the scale it is drawn (a frame on a zoomed board is drawn smaller or larger).
export const framePoint = (box, [x, y]) => [box.left + (box.inset[0] + x) * box.scale[0], box.top + (box.inset[1] + y) * box.scale[1]]
const frameBox = element => element.evaluate(e => {
  const r = e.getBoundingClientRect(), s = getComputedStyle(e)
  return { left: r.left, top: r.top, inset: [e.clientLeft + parseFloat(s.paddingLeft), e.clientTop + parseFloat(s.paddingTop)],
    scale: [e.offsetWidth ? r.width / e.offsetWidth : 1, e.offsetHeight ? r.height / e.offsetHeight : 1] }
})

// What the old interface's readings were taken with (#716), where a part is held to them: a key
// that would type does not (Electron's rawKeyDown), and Tab goes where it goes in the app.
// Playwright's WebKit on a Mac keeps Tab to fields, as Safari does, and Option+Tab goes to
// buttons and links too; the shell has Tab do that by itself (tabFocusesLinks, #688). So Tab is
// sent with Option, and the page told it was without, as the shell's page is.
export const typesText = (key, modifiers = 0) => !(modifiers & 7) && (key === 'Enter' || [...key].length === 1)
export const tabAsTheShell = (platform = process.platform) => platform === 'darwin'
export const hideOption = `for (const type of ['keydown', 'keyup']) window.addEventListener(type, event => {
  if (event.key === 'Tab' && event.altKey) Object.defineProperty(event, 'altKey', { value: false })
}, true)`

// The driver over an open WebKit page (newWebKitPage's): `page` is its Electron stand-in, `playwright`
// the page itself. With `asRecorded` the keys go as the old readings' did (above).
export function webKitDriver({ page, playwright }, { refused = [], close, asRecorded = false, quiet = quietKey, platform = process.platform }) {
  const targets = frameTargets(playwright)
  const cdp = async (method, params = {}, session) => {
    if (method === 'Target.getTargets') return { targetInfos: targets.list() }
    if (method === 'Target.attachToTarget') return { sessionId: targets.find(params.targetId) && params.targetId }
    if (session && method === 'Input.dispatchMouseEvent') {
      const [x, y] = framePoint(await frameBox(await targets.find(session).frameElement()), [params.x, params.y])
      return page.debugger.sendCommand(method, { ...params, x, y })
    }
    // Keys and words go where the keyboard is: in the frame once it was pressed into.
    if (session && !['Input.dispatchKeyEvent', 'Input.insertText'].includes(method)) throw new Error(`框里还没换算调试命令 ${method}。`)
    if (session) targets.find(session)
    return page.debugger.sendCommand(method, params)
  }
  // `engine` tells a scenario where it must make in the page what WebKit cannot send (a pen).
  const driver = {
    engine: 'webkit', run: script => page.executeJavaScript(script), wait, rest: wait, refused, cdp,
    // Run after what was asked before it, but apart from the rest: a failure here fails nothing that follows.
    async aside(script) { await page.settled(); return playwright.evaluate(script) },
    async mouse(type, x, y, extra = {}) { await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra }) },
    async click(x, y) {
      await driver.mouse('mouseMoved', x, y); await driver.mouse('mousePressed', x, y); await driver.mouse('mouseReleased', x, y); await driver.rest(250)
    },
    // Both clicks sent at once (webkit-page.mjs), the second saying it is one, as a person's does.
    async doubleClick(x, y) { await page.doubleClick(x, y, { clickCount: 2 }) },
    async key(key, code, modifiers = 0, { vk = 0, together = false } = {}) {
      if (asRecorded && typesText(key, modifiers)) {
        // In the same queue as the rest: after what was asked before it.
        await page.settled(); await quiet(playwright, { key, code, modifiers, vk }); return driver.rest(250)
      }
      if (asRecorded && key === 'Tab' && tabAsTheShell(platform)) modifiers |= 1
      const send = type => cdp('Input.dispatchKeyEvent', { type, key, code, modifiers, windowsVirtualKeyCode: vk })
      // `together`: the key is let go without waiting to hear that it went down, so it is down no longer than
      // the page takes to hear both (#840).
      if (together) await Promise.all([send('rawKeyDown'), send('keyUp')])
      else { await send('rawKeyDown'); await send('keyUp') }
      await driver.rest(250)
    },
    close,
  }
  return driver
}

// A page on `browser` (Playwright's WebKit) opened at `url`: `width` by `height` at one pixel per
// point, no permissions (WebKit gives none unless asked), ready once `ready` (a script) is true. `init` is a
// script added before the page loads, `pace` changes how the driver waits (page-clock.mjs).
export async function openWebKitDriver(browser, { url, base, width = 1440, height = 900, ready, pages = false, asRecorded = false, init, pace }) {
  // The old readings are in Chinese, and a page loaded again asks the machine for its language: Chinese, whichever that is.
  const opened = await newWebKitPage(browser, { width, height, ...asRecorded && { locale: 'zh-CN' } }), refused = []
  try {
    await askOutside(opened, insideOf(base, pages), route => {
      const address = route.request().url()
      if (allowed(address, base, pages)) return route.continue()
      refused.push(address)
      return route.abort()
    })
    if (asRecorded && tabAsTheShell()) await opened.context.addInitScript(hideOption)
    if (init) await opened.context.addInitScript(init)
    await opened.page.loadURL(url)
    const run = script => opened.page.executeJavaScript(script)
    for (let i = 0; i < 200 && !(await run(ready)); i++) await wait(100)
    if (!(await run(ready))) throw new Error(`页面没有准备好：${url}`)
    const driver = webKitDriver(opened, { refused, close: () => opened.close(), asRecorded })
    pace?.(driver)
    await driver.rest(500)
    return driver
  } catch (error) { await opened.close(); throw error }
}
