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
// What is saved beside the board (#396), without the time it was saved; with `since` (a time in
// milliseconds), only what was saved after it.
const beside = async (kind, since = 0) => {
  const { updatedAt, ...value } = (await api(`/api/${kind}`))[kind === 'selection' ? 'selection' : 'viewState'] || {}
  return updatedAt && Date.parse(updatedAt) > since ? value : null
}
const selected = value => value?.selectedShapes?.map(shape => shape.id).join() ?? null
// Writes to the board itself, leaving out what is saved beside it.
const toBoard = list => list.filter(write => !/ \/api\/(selection|view-state)$/.test(write))
// Where the local service keeps a shape now, as the check's board was drawn.
async function saved(id) {
  const shape = (await api('/api/canvas')).snapshot.store[id]
  return [Math.round(shape.x), Math.round(shape.y)]
}

app.whenReady().then(async () => {
  const report = { errors: [], timing: {} }, writes = []
  // Requests ("METHOD /path") that get no answer, as when the local service is gone (#397), and
  // when each one was turned away.
  let blocked = []
  const refusals = []
  const refused = request => refusals.filter(item => item.request === request).map(item => item.time)
  const gaps = times => times.slice(1).map((time, i) => time - times[i])
  try {
    const window = new BrowserWindow({
      show: false, width: 1200, height: 800, useContentSize: true,
      webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    })
    const page = window.webContents, run = script => page.executeJavaScript(script)
    // Every write the page sends to the local service, as "METHOD /path".
    page.session.webRequest.onBeforeRequest((details, callback) => {
      if (!details.url.startsWith(manifest.base)) return callback({})
      const request = `${details.method} ${new URL(details.url).pathname}`
      if (details.method !== 'GET') writes.push(request)
      const cancel = blocked.includes(request)
      if (cancel) refusals.push({ request, time: Date.now() })
      callback({ cancel })
    })
    // Console errors, but those the old editor writes for each save it expects to fail go to its report.
    let logged = report.errors
    page.on('console-message', detail => { if (detail.level === 'error') logged.push(detail.message.slice(0, 500)) })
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
    // Opening saves beside the board at once what is selected (nothing), and soon the view.
    report.newEditor.openedSelection = selected(await until(() => beside('selection'), Boolean, '打开时存下选中'))
    report.newEditor.openedCamera = (await until(() => beside('view-state'), Boolean, '打开时存下视角')).camera
    report.openWrites = toBoard(writes.splice(0))
    writeFileSync(join(manifest.output, 'new-editor.png'), (await page.capturePage()).toPNG())
    // The first rectangle's left edge (it is hollow: inside, a press starts a selection box).
    press([101, 140], [[131, 160], [191, 200], [251, 240]])
    report.newEditor.dragged = await until(() => saved('shape:a'), at => at[0] !== 100, '拖动存进本机服务')
    report.newEditor.dragWrites = toBoard(writes.splice(0))
    writeFileSync(join(manifest.output, 'new-editor-dragged.png'), (await page.capturePage()).toPNG())
    page.sendInputEvent({ type: 'keyDown', keyCode: 'z', modifiers: ['meta'] })
    page.sendInputEvent({ type: 'keyUp', keyCode: 'z', modifiers: ['meta'] })
    report.newEditor.undone = await until(() => saved('shape:a'), at => at[0] === 100, '撤销存进本机服务')
    report.newEditor.undoWrites = toBoard(writes.splice(0))
    // #397: while the service answers neither saves nor reads, an edit (the selected first
    // rectangle's left edge pulled 50 to the right) stays on screen under the old app's notice,
    // is tried again by itself, waiting longer each time, and leaving is held back; once the
    // service answers, the edit is saved by itself and the notice goes.
    const notices = () => run(`[...document.querySelectorAll('.hicanvas-save-feedback')].map(notice => notice.textContent)`)
    const stacked = () => run(`(([a, b]) => b.top >= a.bottom)(
      [...document.querySelectorAll('.hicanvas-save-feedback')].map(notice => notice.getBoundingClientRect()))`)
    const leave = () => run(`window.hiCanvasPrepareNavigation().then(() => '放行', error => error.message)`)
    blocked = ['POST /api/canvas/operations', 'GET /api/canvas']
    press([101, 140], [[121, 140], [151, 140]])
    await until(notices, list => list.length > 0, '出现尚未保存的提示')
    const tries = await until(() => refused('POST /api/canvas/operations'), times => times.length >= 3, '自动再存两次')
    report.timing.newRetries = gaps(tries)
    // One notice, after two retries: the editor's own error line leaves the held work to it.
    report.unsaved = { notices: await notices(), slower: report.timing.newRetries.map((gap, i) => gap >= [450, 950][i]) }
    // Undo has to save the held edit first, so it fails too: its error gets its own line, under
    // the notice, and stays until the next action.
    page.sendInputEvent({ type: 'keyDown', keyCode: 'z', modifiers: ['meta'] })
    page.sendInputEvent({ type: 'keyUp', keyCode: 'z', modifiers: ['meta'] })
    report.unsaved.withError = (await until(notices, list => list.length === 2, '撤销失败的提示'))
      .map(text => text.startsWith('操作失败：'))
    report.unsaved.stacked = await stacked()
    writeFileSync(join(manifest.output, 'unsaved.png'), (await page.capturePage()).toPNG())
    report.unsaved.leave = await leave()
    report.unsaved.held = await saved('shape:a')
    blocked = []
    report.unsaved.saved = await until(() => saved('shape:a'), at => at[0] === 150, '服务答复后自动存上', 15000)
    report.unsaved.after = (await until(notices, list => list.length === 1, '尚未保存的提示消失'))
      .map(text => text.startsWith('操作失败：'))
    report.unsaved.leaveAfter = await leave()
    writes.splice(0)
    // Selecting and moving the view are not the board's: they are saved beside it. The
    // selection is drawn on a canvas: its handles change the pixels around the rectangle.
    const second = '[data-shape-id="shape:b"]', around = { x: 380, y: 100, width: 140, height: 120 }
    page.sendInputEvent({ type: 'mouseMove', x: 401, y: 160 })
    await wait(300)
    const hovered = (await page.capturePage(around)).toBitmap()
    press([401, 160])
    await until(async () => !(await page.capturePage(around)).toBitmap().equals(hovered), changed => changed, '点选第二个矩形')
    await until(() => beside('selection'), value => selected(value) === 'shape:b', '存下选中')
    // Shift adds the third rectangle (by its left edge): saved in the order they were picked.
    press([251, 440], [], ['shift'])
    const selection = await until(() => beside('selection'), value => value?.selectedShapes.length === 2, '存下两个选中')
    const target = await place(second)
    page.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: -120, canScroll: true })
    await until(() => place(second), at => at[0] !== target[0] || at[1] !== target[1], '滚轮移动画面')
    const { camera } = await until(() => beside('view-state'), value => value?.camera.y !== 0, '存下视角')
    await wait(600)
    const sideWrites = writes.splice(0)
    report.newEditor.viewWrites = toBoard(sideWrites)
    report.newEditor.beside = { camera, saved: ['PUT /api/selection', 'PUT /api/view-state'].filter(write => sideWrites.includes(write)) }
    // Opened again, the board comes back as it was left.
    const left = await place(second)
    await open('new')
    report.newEditor.reopened = await until(() => place(second), at => at?.[0] === left[0] && at?.[1] === left[1], '再打开回到上次的视角')
    writes.splice(0)
    await open('old')
    report.oldEditor = { shapes: await until(() => count('.tl-shape'), n => n === 3, '旧编辑器画出三个形状') }
    report.oldEditor.newEditor = await count('.hicanvas-new-editor')
    // The old editor opens at the view the new one left: the second rectangle where the new one
    // showed it. Once it has settled, it has saved that view as it is.
    const same = at => at?.[0] === left[0] && at?.[1] === left[1]
    report.oldEditor.placed = await until(() => place(`.tl-shape${second}`), same, '旧编辑器打开在新编辑器留下的视角', 3000)
    report.oldEditor.left = left
    await wait(700)
    report.oldEditor.camera = (await beside('view-state')).camera
    // Picking the same rectangles there saves the same description the new editor saved: only
    // what it saved after the first click counts (the new editor's is still there before).
    const at = ([x, y]) => [Math.round((x + camera.x) * camera.z), Math.round((y + camera.y) * camera.z)]
    const clicked = Date.now()
    press(at([401, 160]))
    await until(() => beside('selection', clicked), value => selected(value) === 'shape:b', '旧编辑器存下选中')
    press(at([251, 440]), [], ['shift'])
    report.oldEditor.selection = await until(() => beside('selection', clicked), value => value?.selectedShapes.length === 2, '旧编辑器存下两个选中')
    report.newEditor.selection = selection
    // The same in the old editor, to set the new one beside: the two selected rectangles moved
    // 50 to the right while its board saves get no answer.
    refusals.length = 0
    const oldLogged = logged = []
    blocked = ['PUT /api/canvas']
    const [bx, by] = at([421, 160])
    press([bx, by], [[bx + 20, by], [bx + 50, by]])
    await until(notices, list => list.length > 0, '旧编辑器出现尚未保存的提示')
    const oldTries = await until(() => refused('PUT /api/canvas'), times => times.length >= 3, '旧编辑器自动再存两次')
    report.timing.oldRetries = gaps(oldTries)
    report.oldEditor.unsaved = { notices: await notices(), leave: await leave() }
    blocked = []
    report.oldEditor.unsaved.saved = await until(() => saved('shape:b'), at => at[0] === 450, '旧编辑器服务答复后自动存上')
    report.oldEditor.unsaved.after = await until(notices, list => list.length === 0, '旧编辑器提示消失')
    logged = report.errors
    report.oldEditor.unsaved.logged = [...new Set(oldLogged)]
  } catch (error) { report.error = String(error?.stack || error) }
  writeFileSync(join(manifest.output, 'report.json'), JSON.stringify(report, null, 2))
  app.exit(report.error ? 1 : 0)
})
