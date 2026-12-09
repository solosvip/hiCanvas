// An offscreen window driven the way a person would drive it (#437): pointer and keys go in
// through the browser's own input protocol, so hover, focus rings, hints and menus behave as
// they do for real. The page may only load from `base` (and, with `pages`, the isolated content host
// on its own loopback port under *.localhost, where generated pages are shown); anything else is
// refused and listed. With `desktop`, the page has the desktop shell's own preload, as in the app (#584).
import { BrowserWindow } from 'electron'
import { fileURLToPath } from 'node:url'

const shellPreload = fileURLToPath(new URL('../../desktop/preload.cjs', import.meta.url))

const wait = ms => new Promise(done => setTimeout(done, ms))

export async function openDriver({ url, base, width = 1440, height = 900, ready, partition, pages = false, desktop = false }) {
  const window = new BrowserWindow({ show: false, width, height, useContentSize: true, webPreferences: {
    offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, partition,
    ...desktop ? { preload: shellPreload } : {} } })
  const page = window.webContents, refused = []
  page.session.webRequest.onBeforeRequest((details, callback) => {
    const ok = [base, base.replace(/^http/, 'ws'), 'data:', 'blob:', 'devtools:'].some(start => details.url.startsWith(start))
      || pages && /^(?:http|ws):\/\/[a-z0-9-]+\.localhost:\d+\//.test(details.url)
    if (!ok) refused.push(details.url)
    callback({ cancel: !ok })
  })
  page.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  await window.loadURL(url)
  const run = script => page.executeJavaScript(script)
  for (let i = 0; i < 200 && !(await run(ready)); i++) await wait(100)
  if (!(await run(ready))) throw new Error(`页面没有准备好：${url}`)
  page.debugger.attach('1.3')
  await wait(500)
  // A session of a frame of its own (Target.attachToTarget, flattened) takes input too.
  const cdp = (method, params, session) => page.debugger.sendCommand(method, params, session)
  const driver = {
    run, wait, refused, cdp,
    async mouse(type, x, y, extra = {}) { await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra }) },
    async click(x, y) {
      await driver.mouse('mouseMoved', x, y); await driver.mouse('mousePressed', x, y); await driver.mouse('mouseReleased', x, y); await wait(250)
    },
    async key(key, code, modifiers = 0, { vk = 0 } = {}) {
      await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, modifiers, windowsVirtualKeyCode: vk })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vk }); await wait(250)
    },
    close() { window.destroy() },
  }
  return driver
}
