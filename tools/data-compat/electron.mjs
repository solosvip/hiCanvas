// The data check's windows (#583), run by tools/data-compat-check.mjs in Electron. Each board of the
// manifest is opened offscreen, the way a person opens it, on the service at `base` and nowhere else:
// in the new editor (mode "new") or in the old app's editor (mode "old", the 0.0.16 service). What a
// board's page throws, whether its shapes are all there and, in the new editor, whether a save round
// trip (select all, one step right, one step left) leaves it as it was are written to `result`;
// only counts, kinds, ids and field names, never what is on the board.
import { app, BrowserWindow } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { recordCounts, snapshotDifference } from './inspect.mjs'

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)
const wait = ms => new Promise(done => setTimeout(done, ms))
// Progress for whoever runs the check: board numbers and steps only.
const started = Date.now(), side = manifest.mode === 'new' ? '新版' : '旧版'
const step = (n, what) => console.log(`  ${side} #${n} ${what}（${Math.round((Date.now() - started) / 1000)}s）`)
const documentKinds = ['shape', 'asset', 'binding', 'page', 'document']

async function board(id) {
  const response = await fetch(`${manifest.base}/api/canvas?conversation=${encodeURIComponent(id)}`, { headers: { 'x-hicanvas-client': '1' } })
  if (!response.ok) throw new Error(`读取画板失败（HTTP ${response.status}）`)
  return response.json()
}

async function openPage(url, partition) {
  const window = new BrowserWindow({ show: false, width: 1440, height: 900, useContentSize: true, webPreferences: {
    offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, partition } })
  const page = window.webContents, seen = { exceptions: [], consoleErrors: 0, refused: 0, crashed: false }
  page.session.webRequest.onBeforeRequest((details, callback) => {
    const ok = [manifest.base, manifest.base.replace(/^http/, 'ws'), 'data:', 'blob:', 'devtools:'].some(start => details.url.startsWith(start))
      || /^(?:http|ws):\/\/[a-z0-9-]+\.localhost:\d+\//.test(details.url)
    if (!ok) seen.refused++
    callback({ cancel: !ok })
  })
  page.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  page.on('render-process-gone', () => { seen.crashed = true })
  // The debugger waits for a page to talk to: a blank one first, so it already listens when the
  // board's page starts and sees what that throws from its first line on.
  await window.loadURL('about:blank')
  page.debugger.attach('1.3')
  page.debugger.on('message', (_event, method, params) => {
    // The kind of what was thrown and where in the app's code, never its message.
    if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails, at = details.url ? `${details.url.replace(/^.*\//, '').replace(/\?.*$/, '')}:${details.lineNumber}` : ''
      seen.exceptions.push(`${details.exception?.className ?? 'Error'}${at && ` @ ${at}`}`)
    }
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') seen.consoleErrors++
  })
  await page.debugger.sendCommand('Runtime.enable')
  await window.loadURL(url).catch(() => {})
  const run = script => page.executeJavaScript(script).catch(() => null)
  const key = async (key, code, vk, modifiers = 0) => {
    await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers })
    await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers })
    await wait(300)
  }
  return { window, seen, run, key }
}

// Waits until `read()` stops changing (and, with `want`, reaches it); its last value.
async function settle(read, { want, timeout = 30000 } = {}) {
  let last = await read(), since = Date.now()
  const start = Date.now()
  while (Date.now() - start < timeout) {
    await wait(250)
    const now = await read()
    if (JSON.stringify(now) !== JSON.stringify(last)) { last = now; since = Date.now() }
    if (want !== undefined && JSON.stringify(now) === JSON.stringify(want) && Date.now() - since > 500) return now
    if (want === undefined && Date.now() - since > 2000) return now
  }
  return last
}

const drawnShapes = 'new Set([...document.querySelectorAll("[data-shape-id]")].map(node => node.dataset.shapeId)).size'
const editorCounts = `(() => { const editor = window.__cowartEditor; if (!editor) return null; const counts = {}
  for (const record of editor.store.allRecords()) { if (!${JSON.stringify(documentKinds)}.includes(record.typeName)) continue
    const kind = record.type ? record.typeName + ':' + record.type : record.typeName; counts[kind] = (counts[kind] ?? 0) + 1 }
  return counts })()`

async function checkNew({ id, n }) {
  const before = await board(id), shapes = Object.values(before.snapshot.store).filter(record => record.typeName === 'shape').length
  const page = await openPage(`${manifest.base}/?conversation=${encodeURIComponent(id)}&editor=new`, `data-compat-new-${n}`)
  try {
    step(n, '页面载入')
    const ready = await settle(() => page.run('!!document.querySelector(\'[data-testid="toolbar.handle"]\')'), { want: true })
    step(n, ready ? '界面出来了' : '界面没出来')
    const drawn = ready ? await settle(() => page.run(drawnShapes), { want: shapes }) : 0
    step(n, `画出 ${drawn}/${shapes}`)
    const opened = await board(id)
    const result = { ready: Boolean(ready), shapes, drawn, openWrites: snapshotDifference(before.snapshot, opened.snapshot) }
    if (!ready || !shapes) return { ...result, roundTrip: { skipped: ready ? '空画板' : '没打开' }, seen: page.seen }
    await page.window.webContents.focus()
    await page.key('a', 'KeyA', 65, 4)
    await page.key('ArrowRight', 'ArrowRight', 39)
    await page.key('ArrowLeft', 'ArrowLeft', 37)
    const revisions = await settle(async () => (await board(id)).revision, { timeout: 15000 })
    step(n, '保存往返结束')
    const after = await board(id)
    const roundTrip = revisions === opened.revision ? { skipped: '没有能移动的形状（全部锁定，或选不中）' }
      : { difference: snapshotDifference(opened.snapshot, after.snapshot) }
    return { ...result, roundTrip, seen: page.seen }
  } finally { page.window.destroy() }
}

async function checkOld({ id, n }) {
  const served = await board(id)
  const page = await openPage(`${manifest.base}/?conversation=${encodeURIComponent(id)}`, `data-compat-old-${n}`)
  try {
    const want = recordCounts({ store: Object.fromEntries(Object.entries(served.snapshot.store).filter(([, r]) => documentKinds.includes(r.typeName))) })
    step(n, '页面载入')
    const counts = await settle(() => page.run(editorCounts), { want })
    step(n, counts ? '编辑器读到记录' : '编辑器没出来')
    await wait(1500)
    const after = await board(id)
    return { ready: counts !== null, servedCounts: recordCounts(served.snapshot), editorCounts: counts, want,
      openWrites: snapshotDifference(served.snapshot, after.snapshot), seen: page.seen }
  } finally { page.window.destroy() }
}

app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const result = { mode: manifest.mode, boards: [] }
  for (const item of manifest.boards) {
    try { result.boards.push({ n: item.n, id: item.id, ...(manifest.mode === 'new' ? await checkNew(item) : await checkOld(item)) }) }
    catch (error) { result.boards.push({ n: item.n, id: item.id, error: String(error?.message ?? error).split('\n')[0] }) }
  }
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(0)
})
