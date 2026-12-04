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
// Where the local service keeps a shape now, as the check's board was drawn.
async function saved(id) {
  const response = await fetch(`${manifest.base}/api/canvas?conversation=${manifest.board}`, { headers: { 'x-hicanvas-client': '1' } })
  const shape = (await response.json()).snapshot.store[id]
  return [Math.round(shape.x), Math.round(shape.y)]
}

app.whenReady().then(async () => {
  const report = { errors: [] }
  try {
    const window = new BrowserWindow({
      show: false, width: 1200, height: 800, useContentSize: true,
      webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    })
    const page = window.webContents, count = selector => page.executeJavaScript(`document.querySelectorAll(${JSON.stringify(selector)}).length`)
    page.on('console-message', detail => { if (detail.level === 'error') report.errors.push(detail.message.slice(0, 500)) })
    const open = editor => window.loadURL(`${manifest.base}/?conversation=${manifest.board}&editor=${editor}`)
    await open('new')
    report.newEditor = { shapes: await until(() => count('.hicanvas-new-editor [data-shape-id]'), n => n === 3, '新编辑器画出三个形状') }
    report.newEditor.oldEditor = await count('.tl-container')
    writeFileSync(join(manifest.output, 'new-editor.png'), (await page.capturePage()).toPNG())
    // The first rectangle's left edge (it is hollow: inside, a press starts a selection box).
    page.sendInputEvent({ type: 'mouseMove', x: 101, y: 140 })
    page.sendInputEvent({ type: 'mouseDown', x: 101, y: 140, button: 'left', clickCount: 1 })
    for (const [x, y] of [[131, 160], [191, 200], [251, 240]]) {
      await wait(40)
      page.sendInputEvent({ type: 'mouseMove', x, y, button: 'left', modifiers: ['leftButtonDown'] })
    }
    page.sendInputEvent({ type: 'mouseUp', x: 251, y: 240, button: 'left', clickCount: 1 })
    report.newEditor.dragged = await until(() => saved('shape:a'), at => at[0] !== 100, '拖动存进本机服务')
    writeFileSync(join(manifest.output, 'new-editor-dragged.png'), (await page.capturePage()).toPNG())
    page.sendInputEvent({ type: 'keyDown', keyCode: 'z', modifiers: ['meta'] })
    page.sendInputEvent({ type: 'keyUp', keyCode: 'z', modifiers: ['meta'] })
    report.newEditor.undone = await until(() => saved('shape:a'), at => at[0] === 100, '撤销存进本机服务')
    await open('old')
    report.oldEditor = { shapes: await until(() => count('.tl-shape'), n => n === 3, '旧编辑器画出三个形状') }
    report.oldEditor.newEditor = await count('.hicanvas-new-editor')
  } catch (error) { report.error = String(error?.stack || error) }
  writeFileSync(join(manifest.output, 'report.json'), JSON.stringify(report, null, 2))
  app.exit(report.error ? 1 : 0)
})
