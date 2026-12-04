// The product app's window for tools/renderer-preview/host-check.mjs (#395): the board in the
// new editor behind the development switch, then in the old one once the switch is off.
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { installCaptureRetry } from './capture-retry.mjs'

installCaptureRetry(app)
const manifest = JSON.parse(readFileSync(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(read, done, what, ms = 30000) {
  const end = Date.now() + ms
  for (;;) {
    const value = await read()
    if (done(value)) return value
    if (Date.now() > end) throw new Error(`${what}没有等到：${JSON.stringify(value)}`)
    await wait(50)
  }
}
const api = async path => (await fetch(`${manifest.base}${path}?conversation=${manifest.board}`, { headers: { 'x-hicanvas-client': '1' } })).json()
// Where the local service keeps a shape now, as the check's board was drawn.
async function saved(id) {
  const shape = (await api('/api/canvas')).snapshot.store[id]
  return [Math.round(shape.x), Math.round(shape.y)]
}

app.whenReady().then(async () => {
  const report = { errors: [] }, writes = []
  try {
    const window = new BrowserWindow({
      show: false, width: 1200, height: 800, useContentSize: true,
      webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    })
    const page = window.webContents, run = script => page.executeJavaScript(script)
    // Every write the page sends to the local service, as "METHOD /path".
    page.session.webRequest.onBeforeRequest((details, callback) => {
      if (details.url.startsWith(manifest.base) && details.method !== 'GET') writes.push(`${details.method} ${new URL(details.url).pathname}`)
      callback({})
    })
    page.on('console-message', detail => { if (detail.level === 'error') report.errors.push(detail.message.slice(0, 500)) })
    const count = selector => run(`document.querySelectorAll(${JSON.stringify(selector)}).length`)
    const place = selector => run(`(r => r && [Math.round(r.left), Math.round(r.top)])(
      document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect())`)
    const press = ([x, y], path = [], modifiers = []) => {
      page.sendInputEvent({ type: 'mouseMove', x, y })
      page.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1, modifiers })
      for (const [px, py] of path) page.sendInputEvent({ type: 'mouseMove', x: px, y: py, button: 'left', modifiers: ['leftButtonDown'] })
      const [ux, uy] = path.at(-1) || [x, y]
      page.sendInputEvent({ type: 'mouseUp', x: ux, y: uy, button: 'left', clickCount: 1 })
    }
    const open = editor => window.loadURL(`${manifest.base}/?conversation=${manifest.board}&editor=${editor}`)
    await open('new')
    const shapes = await until(() => count('.hicanvas-new-editor [data-shape-id]'), n => n === 3, '新编辑器画出三个形状')
    // Development mounts it twice and drops the first: one canvas, and it has the keys.
    const canvases = await count('.hicanvas-new-editor-canvas')
    const focused = await run(`document.activeElement?.className ?? ''`)
    report.newEditor = { shapes, canvases, focused, oldEditor: await count('.tl-container') }
    report.openWrites = writes.splice(0)
    writeFileSync(join(manifest.output, 'new-editor.png'), (await page.capturePage()).toPNG())
    // The first rectangle's left edge (it is hollow: inside, a press starts a selection box).
    press([101, 140], [[131, 160], [191, 200], [251, 240]])
    report.newEditor.dragged = await until(() => saved('shape:a'), at => at[0] !== 100, '拖动存进本机服务')
    report.newEditor.dragWrites = writes.splice(0)
    writeFileSync(join(manifest.output, 'new-editor-dragged.png'), (await page.capturePage()).toPNG())
    page.sendInputEvent({ type: 'keyDown', keyCode: 'z', modifiers: ['meta'] })
    page.sendInputEvent({ type: 'keyUp', keyCode: 'z', modifiers: ['meta'] })
    report.newEditor.undone = await until(() => saved('shape:a'), at => at[0] === 100, '撤销存进本机服务')
    report.newEditor.undoWrites = writes.splice(0)
    // Selecting and moving the view are not the board's: nothing is written for them. The
    // selection is drawn on a canvas: its handles change the pixels around the rectangle.
    const second = '[data-shape-id="shape:b"]', around = { x: 380, y: 100, width: 140, height: 120 }
    page.sendInputEvent({ type: 'mouseMove', x: 401, y: 160 })
    await wait(300)
    const hovered = (await page.capturePage(around)).toBitmap()
    press([401, 160])
    await until(async () => !(await page.capturePage(around)).toBitmap().equals(hovered), changed => changed, '点选第二个矩形')
    const target = await place(second)
    page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: -120, canScroll: true })
    await until(() => place(second), at => at[0] !== target[0] || at[1] !== target[1], '滚轮移动画面')
    await wait(500)
    report.newEditor.viewWrites = writes.splice(0)
    await open('old')
    report.oldEditor = { shapes: await until(() => count('.tl-shape'), n => n === 3, '旧编辑器画出三个形状') }
    report.oldEditor.newEditor = await count('.hicanvas-new-editor')
    // Where the old editor opens a board that has no saved view: it saves that view at once.
    report.oldEditor.camera = (await until(() => api('/api/view-state'), value => value.viewState, '旧编辑器存下视角')).viewState.camera
  } catch (error) { report.error = String(error?.stack || error) }
  writeFileSync(join(manifest.output, 'report.json'), JSON.stringify(report, null, 2))
  app.exit(report.error ? 1 : 0)
})
