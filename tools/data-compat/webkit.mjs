// The data check's windows (#583), opened in WebKit, the engine of the Swift shell (ADR 0025), by
// tools/data-compat-check.mjs. Each board of `boards` is opened offscreen, the way a person opens it,
// on the service at `base` and nowhere else: in the new editor (mode "new") or in the old app's editor
// (mode "old", the 0.0.16 service). What a board's page throws, whether its shapes are all there and, in
// the new editor, whether a save round trip (select all, one step right, one step left) leaves it as it
// was are given back; only counts, kinds, ids and field names, never what is on the board.
import { launchWebKit } from '../webkit-page.mjs'
import { recordCounts, snapshotDifference } from './inspect.mjs'

const wait = ms => new Promise(done => setTimeout(done, ms))
const documentKinds = ['shape', 'asset', 'binding', 'page', 'document']
const drawnShapes = 'new Set([...document.querySelectorAll("[data-shape-id]")].map(node => node.dataset.shapeId)).size'
const editorCounts = `(() => { const editor = window.__cowartEditor; if (!editor) return null; const counts = {}
  for (const record of editor.store.allRecords()) { if (!${JSON.stringify(documentKinds)}.includes(record.typeName)) continue
    const kind = record.type ? record.typeName + ':' + record.type : record.typeName; counts[kind] = (counts[kind] ?? 0) + 1 }
  return counts })()`

// The kind of what a page threw and where in the app's code (its first line of ours), never its message.
export function thrownAt(error) {
  const place = String(error?.stack ?? '').match(/(?:https?|blob):\/\/[^\s)]*?([^/\s)?]+)(?:\?[^\s):]*)?:(\d+):\d+/)
  return `${error?.name || 'Error'}${place ? ` @ ${place[1]}:${place[2]}` : ''}`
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

export async function openBoards({ mode, base, boards }) {
  const started = Date.now(), side = mode === 'new' ? '新版' : '旧版'
  // Progress for whoever runs the check: board numbers and steps only.
  const step = (n, what) => console.log(`  ${side} #${n} ${what}（${Math.round((Date.now() - started) / 1000)}s）`)
  const board = async id => {
    const response = await fetch(`${base}/api/canvas?conversation=${encodeURIComponent(id)}`, { headers: { 'x-hicanvas-client': '1' } })
    if (!response.ok) throw new Error(`读取画板失败（HTTP ${response.status}）`)
    return response.json()
  }
  const allowed = url => [base, base.replace(/^http/, 'ws'), 'data:', 'blob:', 'about:'].some(start => url.startsWith(start))
    || /^(?:http|ws):\/\/[a-z0-9-]+\.localhost:\d+\//.test(url)

  // A page of its own (its own storage, as each Electron window had its own partition), refused anything
  // off the service and its content pages, asked for nothing it may use.
  async function openPage(url) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage(), seen = { exceptions: [], consoleErrors: 0, refused: 0, crashed: false }
    await context.route('**/*', route => {
      if (allowed(route.request().url())) return route.continue()
      seen.refused++
      return route.abort()
    })
    await context.routeWebSocket(address => !allowed(String(address)), socket => { seen.refused++; socket.close() })
    page.on('pageerror', error => seen.exceptions.push(thrownAt(error)))
    page.on('console', message => { if (message.type() === 'error') seen.consoleErrors++ })
    page.on('crash', () => { seen.crashed = true })
    await page.goto(url, { waitUntil: 'commit' }).catch(() => {})
    const run = script => page.evaluate(script).catch(() => null)
    const key = async name => { await page.keyboard.press(name).catch(() => {}); await wait(300) }
    return { seen, run, key, close: () => context.close() }
  }

  async function checkNew({ id, n }) {
    const before = await board(id), shapes = Object.values(before.snapshot.store).filter(record => record.typeName === 'shape').length
    const page = await openPage(`${base}/?conversation=${encodeURIComponent(id)}`)
    try {
      step(n, '页面载入')
      const ready = await settle(() => page.run('!!document.querySelector(\'[data-testid="toolbar.handle"]\')'), { want: true })
      step(n, ready ? '界面出来了' : '界面没出来')
      const drawn = ready ? await settle(() => page.run(drawnShapes), { want: shapes }) : 0
      step(n, `画出 ${drawn}/${shapes}`)
      const opened = await board(id)
      const result = { ready: Boolean(ready), shapes, drawn, openWrites: snapshotDifference(before.snapshot, opened.snapshot) }
      if (!ready || !shapes) return { ...result, roundTrip: { skipped: ready ? '空画板' : '没打开' }, seen: page.seen }
      await page.key('Meta+KeyA')
      await page.key('ArrowRight')
      await page.key('ArrowLeft')
      const revisions = await settle(async () => (await board(id)).revision, { timeout: 15000 })
      step(n, '保存往返结束')
      const after = await board(id)
      const roundTrip = revisions === opened.revision ? { skipped: '没有能移动的形状（全部锁定，或选不中）' }
        : { difference: snapshotDifference(opened.snapshot, after.snapshot) }
      return { ...result, roundTrip, seen: page.seen }
    } finally { await page.close() }
  }

  async function checkOld({ id, n }) {
    const served = await board(id)
    const page = await openPage(`${base}/?conversation=${encodeURIComponent(id)}`)
    try {
      const documents = Object.entries(served.snapshot.store).filter(([, record]) => documentKinds.includes(record.typeName))
      const want = recordCounts({ store: Object.fromEntries(documents) })
      step(n, '页面载入')
      const counts = await settle(() => page.run(editorCounts), { want })
      step(n, counts ? '编辑器读到记录' : '编辑器没出来')
      await wait(1500)
      const after = await board(id)
      return { ready: counts !== null, servedCounts: recordCounts(served.snapshot), editorCounts: counts, want,
        openWrites: snapshotDifference(served.snapshot, after.snapshot), seen: page.seen }
    } finally { await page.close() }
  }

  const browser = await launchWebKit(), results = []
  try {
    for (const item of boards) {
      try { results.push({ n: item.n, id: item.id, ...(mode === 'new' ? await checkNew(item) : await checkOld(item)) }) }
      catch (error) { results.push({ n: item.n, id: item.id, error: String(error?.message ?? error).split('\n')[0] }) }
    }
  } finally { await browser.close() }
  return results
}
