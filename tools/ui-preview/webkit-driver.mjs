// The driver of driver.mjs in WebKit (#622, ADR 0025): the same few things a scenario asks of it
// (run, wait, mouse, click, key, cdp, refused, close), over a page of Playwright's WebKit
// (tools/webkit-page.mjs) instead of an offscreen Electron window. Its debugger commands are the
// ones webkit-page.mjs turns into Playwright's, and these for a frame of its own: Chromium gives a
// frame of another origin a session of its own and input straight into it; Playwright's WebKit has
// none, so a frame is a session here and its input goes in at the page's point over the frame's
// (through the page above it, as a person's pointer does). The page may only load from `base` (and,
// with `pages`, the isolated content host under *.localhost); anything else is refused and listed.
import { newWebKitPage } from '../webkit-page.mjs'

const wait = ms => new Promise(done => setTimeout(done, ms))

// Whether a request may go: to the page's own service, or with `pages` to the content host.
export const allowed = (url, base, pages) => [base, base.replace(/^http/, 'ws'), 'data:', 'blob:'].some(start => url.startsWith(start))
  || pages && /^(?:http|ws):\/\/[a-z0-9-]+\.localhost:\d+\//.test(url)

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

// The driver over an open WebKit page (newWebKitPage's): `page` is its Electron stand-in, `playwright`
// the page itself.
export function webKitDriver({ page, playwright }, { refused = [], close }) {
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
    engine: 'webkit', run: script => page.executeJavaScript(script), wait, refused, cdp,
    async mouse(type, x, y, extra = {}) { await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra }) },
    async click(x, y) {
      await driver.mouse('mouseMoved', x, y); await driver.mouse('mousePressed', x, y); await driver.mouse('mouseReleased', x, y); await wait(250)
    },
    async key(key, code, modifiers = 0, { vk = 0 } = {}) {
      await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, modifiers, windowsVirtualKeyCode: vk })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vk }); await wait(250)
    },
    close,
  }
  return driver
}

// A page on `browser` (Playwright's WebKit) opened at `url` as openDriver opens its window: `width` by
// `height` at one pixel per point, no permissions (WebKit gives none unless asked), ready once `ready`
// (a script) is true. `desktop` (the Electron shell's preload) WebKit cannot have.
export async function openWebKitDriver(browser, { url, base, width = 1440, height = 900, ready, pages = false, desktop = false }) {
  if (desktop) throw new Error('WebKit 里没有 Electron 外壳的 preload：这一部分要在真外壳里查（#621）。')
  const opened = await newWebKitPage(browser, { width, height }), refused = []
  try {
    await opened.context.route(() => true, route => {
      const address = route.request().url()
      if (allowed(address, base, pages)) return route.continue()
      refused.push(address)
      return route.abort()
    })
    await opened.page.loadURL(url)
    const run = script => opened.page.executeJavaScript(script)
    for (let i = 0; i < 200 && !(await run(ready)); i++) await wait(100)
    if (!(await run(ready))) throw new Error(`页面没有准备好：${url}`)
    await wait(500)
    return webKitDriver(opened, { refused, close: () => opened.close() })
  } catch (error) { await opened.close(); throw error }
}
