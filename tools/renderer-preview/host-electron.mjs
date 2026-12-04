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
// A picture one pixel across, for a web page's preview.
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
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
// Someone else's change to the board, straight to the local service (#398).
async function elsewhere(operations) {
  const { revision } = await api('/api/canvas')
  const reply = await fetch(`${manifest.base}/api/canvas/operations?conversation=${manifest.board}`, {
    method: 'POST', body: JSON.stringify({ expectedRevision: revision, operations }),
    headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json', 'x-hicanvas-actor': 'remote:host-check' },
  })
  if (!reply.ok) throw new Error(`别处的改动没存上：${reply.status}`)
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
    // Files the page downloads land in the check's folder (#398).
    const downloads = []
    page.session.on('will-download', (event, item) => {
      const path = join(manifest.output, item.getFilename())
      item.setSavePath(path)
      item.once('done', (done, state) => downloads.push({ name: item.getFilename(), state, path }))
    })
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
    // #398: the same edge pulled back 30 while the service answers nothing, and someone else moves
    // that rectangle meanwhile: the edit no longer fits the board and is stuck. The notice asks
    // for a backup first; once it is saved, the latest board is loaded, and undo leaves it be.
    // `selector` finds the notice: the new editor's, or the old app's.
    // `focused`: the button the keyboard is on, if it is in the notice.
    const conflictNotice = selector => run(`(notice => notice && {
      text: notice.firstChild.textContent, buttons: [...notice.querySelectorAll('button')].map(button => [button.textContent, button.disabled]),
      first: !notice.previousElementSibling, focused: notice.contains(document.activeElement) ? document.activeElement.textContent : null,
    })(document.querySelector(${JSON.stringify(selector)}))`)
    // How the notice looks, as the page lays it out.
    const looks = selector => run(`(notice => {
      const box = element => (r => [Math.round(r.width), Math.round(r.height)])(element.getBoundingClientRect())
      const style = element => (s => [s.fontFamily, s.fontSize, s.lineHeight, s.padding, s.borderWidth, s.borderRadius].join(' | '))(getComputedStyle(element))
      return {
        notice: [box(notice), style(notice), getComputedStyle(notice).boxShadow],
        buttons: [...notice.querySelectorAll('button')].map(button => [box(button), style(button)]),
      }
    })(document.querySelector(${JSON.stringify(selector)}))`)
    const centre = selector => run(`(r => [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)])(
      document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
    // Backs up, loads the latest board, then undoes: what each step showed.
    async function resolveConflict(selector, shape) {
      const step = {}
      step.asked = await until(() => conflictNotice(selector), Boolean, '出现冲突提示')
      step.looks = await looks(selector)
      press(await centre(`${selector} button:nth-of-type(1)`))
      const [backup] = await until(() => downloads.splice(0), list => list.length === 1, '备份下载完')
      const kept = JSON.parse(readFileSync(backup.path, 'utf8')).store[shape]
      step.backup = { name: /^hicanvas-unsaved-\d+\.json$/.test(backup.name), state: backup.state, at: [kept.x, kept.y].map(Math.round) }
      step.backedUp = await until(() => conflictNotice(selector), value => value?.buttons[1][1] === false, '备份后能加载')
      press(await centre(`${selector} button:nth-of-type(2)`))
      step.gone = await until(() => conflictNotice(selector), value => value === null, '加载后提示消失')
      step.loaded = await saved(shape)
      page.sendInputEvent({ type: 'keyDown', keyCode: 'z', modifiers: ['meta'] })
      page.sendInputEvent({ type: 'keyUp', keyCode: 'z', modifiers: ['meta'] })
      await wait(800)
      step.afterUndo = await saved(shape)
      return step
    }
    blocked = ['POST /api/canvas/operations', 'GET /api/canvas']
    press([151, 140], [[141, 140], [121, 140]])
    await until(notices, list => list.some(text => text.includes('尚未保存')), '又出现尚未保存的提示')
    await elsewhere([{ type: 'update', id: 'shape:a', changes: { y: 300 } }])
    blocked = []
    await until(() => conflictNotice('.hicanvas-conflict-notice'), Boolean, '出现冲突提示')
    writeFileSync(join(manifest.output, 'conflict.png'), (await page.capturePage()).toPNG())
    report.conflict = await resolveConflict('.hicanvas-conflict-notice', 'shape:a')
    report.conflict.notices = await notices()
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
    const onScreen = (view, [x, y]) => [Math.round((x + view.x) * view.z), Math.round((y + view.y) * view.z)]
    const at = point => onScreen(camera, point)
    const clicked = Date.now()
    press(at([401, 160]))
    await until(() => beside('selection', clicked), value => selected(value) === 'shape:b', '旧编辑器存下选中')
    press(at([251, 440]), [], ['shift'])
    report.oldEditor.selection = await until(() => beside('selection', clicked), value => value?.selectedShapes.length === 2, '旧编辑器存下两个选中')
    report.newEditor.selection = selection
    // The same in the old editor, to set the new one beside: the third rectangle (clear of its
    // toolbars and of the clipboard's below), picked on its own and then moved 50 to the right
    // (it moves only once picked) while its board saves get no answer.
    const [cx, cy] = at([300, 440])
    press([cx, cy])
    await until(() => beside('selection', clicked), value => selected(value) === 'shape:c', '旧编辑器只选中第三个矩形')
    refusals.length = 0
    const oldLogged = logged = []
    blocked = ['PUT /api/canvas']
    press([cx, cy], [[cx + 20, cy], [cx + 50, cy]])
    await until(notices, list => list.length > 0, '旧编辑器出现尚未保存的提示')
    const oldTries = await until(() => refused('PUT /api/canvas'), times => times.length >= 3, '旧编辑器自动再存两次')
    report.timing.oldRetries = gaps(oldTries)
    report.oldEditor.unsaved = { notices: await notices(), leave: await leave() }
    blocked = []
    report.oldEditor.unsaved.saved = await until(() => saved('shape:c'), at => at[0] === 300, '旧编辑器服务答复后自动存上')
    report.oldEditor.unsaved.after = await until(notices, list => list.length === 0, '旧编辑器提示消失')
    report.oldEditor.unsaved.logged = [...new Set(oldLogged)]
    // #398 in the old app: the third rectangle moved again while its board saves and reads get
    // no answer, and someone else moves it meanwhile; its save then meets the newer version.
    const oldConflictLogged = logged = []
    blocked = ['PUT /api/canvas', 'GET /api/canvas']
    const [mx, my] = at([350, 440])
    press([mx, my], [[mx + 20, my], [mx + 50, my]])
    await until(notices, list => list.length > 0, '旧编辑器又出现尚未保存的提示')
    await elsewhere([{ type: 'update', id: 'shape:c', changes: { y: 500 } }])
    blocked = []
    await until(() => conflictNotice('[data-cowart-save-conflict]'), Boolean, '旧编辑器出现冲突提示')
    writeFileSync(join(manifest.output, 'old-conflict.png'), (await page.capturePage()).toPNG())
    report.oldEditor.conflict = await resolveConflict('[data-cowart-save-conflict]', 'shape:c')
    report.oldEditor.conflict.notices = await notices()
    logged = report.errors
    report.oldEditor.conflict.logged = [...new Set(oldConflictLogged)]
    // Loading the latest board puts the old app's view back at the origin, and it saves that.
    report.oldEditor.conflict.view = (await beside('view-state')).camera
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
    press(onScreen(report.oldEditor.conflict.view, [401, 160]))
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
    // A pasted web address becomes a card that reads the page's title, description and picture
    // (#410). The page answers its own request for the page's preview, so no website is asked;
    // the picture is still saved with the board by the local service. The address's name can
    // never be looked up (.invalid): should that stand-in be missed, no website is reached either.
    await run(`(() => {
      const real = window.fetch
      window.fetch = (input, init) => {
        if (String(input) !== '/api/bookmark/preview') return real(input, init)
        const metadata = { title: '合成网页', description: '合成网页的描述', url: JSON.parse(init.body).url }
        const media = { image: { status: 'ready', dataUrl: 'data:image/png;base64,${PIXEL}' }, favicon: { status: 'absent' } }
        return Promise.resolve(new Response(JSON.stringify({ metadata, media, notices: [] }), { headers: { 'content-type': 'application/json' } }))
      }
    })()`)
    report.bookmark = { taken: await send('paste', JSON.stringify({ 'text/plain': 'https://hicanvas-check.invalid/' })) }
    const card = async () => {
      const store = (await api('/api/canvas')).snapshot.store
      const shape = Object.values(store).find(record => record.typeName === 'shape' && record.type === 'bookmark')
      return shape && { size: [shape.props.w, shape.props.h], ...store[shape.props.assetId]?.props }
    }
    const { title, description, image, favicon, size } = await until(card, value => value?.title === '合成网页', '书签补上标题和描述')
    const boardPicture = new RegExp(`^/c/${manifest.board}/assets/[\\w-]+-media-import-`)
    report.bookmark.card = { title, description, image: boardPicture.test(image), favicon, size }
    // Then the upload's pass is given back, which clears what the board did not take (#204).
    await until(() => toBoard(writes).length, n => n >= 5, '书签上传收尾')
    report.bookmark.writes = toBoard(writes.splice(0))
  } catch (error) { report.error = String(error?.stack || error) }
  writeFileSync(join(manifest.output, 'report.json'), JSON.stringify(report, null, 2))
  app.exit(report.error ? 1 : 0)
})
