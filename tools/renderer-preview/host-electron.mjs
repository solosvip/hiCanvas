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
    // Copy, paste and cut through the clipboard (#404), without touching the system's: the
    // page's clipboard is swapped for one in memory, and copy, cut and paste events carrying
    // their own data are sent to the focused canvas. (The Edit menu's commands, which send these
    // events from the system clipboard, and what that clipboard does to the formats, are checked
    // by hand.)
    await open('new')
    await until(() => count('.hicanvas-new-editor [data-shape-id]'), n => n === 3, '新编辑器再画出三个形状')
    await run(`(() => {
      window.__copied = null
      const write = async items => {
        const out = {}
        for (const item of items) for (const type of item.types) out[type] = await (await item.getType(type)).text()
        window.__copied = out
      }
      const writeText = async text => { window.__copied = { 'text/plain': text } }
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write, writeText } })
    })()`)
    const picked = Date.now()
    press(at([401, 160]))
    await until(() => beside('selection', picked), value => selected(value) === 'shape:b', '新编辑器选中第二个矩形')
    writes.splice(0)
    // Whether the page took the event (it then prevents the browser's own copy or paste).
    const send = (type, formats) => run(`(() => {
      const data = new DataTransfer()
      for (const [type, text] of Object.entries(${formats} || {})) data.setData(type, text)
      return !document.activeElement.dispatchEvent(new ClipboardEvent('${type}', { bubbles: true, cancelable: true, clipboardData: data }))
    })()`)
    report.clipboard = { copyTaken: await send('copy', 'null') }
    report.clipboard.copied = Object.keys(await until(() => run('window.__copied'), Boolean, '复制写进剪贴板')).sort()
    report.clipboard.pasteTaken = await send('paste', 'window.__copied')
    const onBoard = async () => Object.values((await api('/api/canvas')).snapshot.store).filter(record => record.typeName === 'shape')
    report.clipboard.shapes = (await until(onBoard, list => list.length === 4, '粘贴存进本机服务')).length
    report.clipboard.writes = toBoard(writes.splice(0))
    // Cutting the pasted copy takes it away again; plain text from another app becomes a text.
    report.clipboard.cutTaken = await send('cut', 'null')
    report.clipboard.afterCut = (await until(onBoard, list => list.length === 3, '剪切存进本机服务')).length
    report.clipboard.cutWrites = toBoard(writes.splice(0))
    report.clipboard.textTaken = await send('paste', JSON.stringify({ 'text/plain': '别处的文字' }))
    const pasted = await until(onBoard, list => list.length === 4, '贴进别处的文字')
    report.clipboard.text = pasted.filter(shape => JSON.stringify(shape.props.richText ?? '').includes('别处的文字')).map(shape => shape.type)
    report.clipboard.textWrites = toBoard(writes.splice(0))
  } catch (error) { report.error = String(error?.stack || error) }
  writeFileSync(join(manifest.output, 'report.json'), JSON.stringify(report, null, 2))
  app.exit(report.error ? 1 : 0)
})
