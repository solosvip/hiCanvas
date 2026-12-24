// One board of the product app in a page of its own, for the parts of the window check (./host-check.mjs): three hollow
// rectangles, a (100, 100), b (400, 120) and c (250, 400), each 100 by 80. What it hands a part is what the part looks,
// presses and asks the local service with.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { newWebKitPage } from '../webkit-page.mjs'

export const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
export async function until(read, done, what, ms = 30000) {
  const end = Date.now() + ms
  for (;;) {
    const value = await read()
    if (done(value)) return value
    if (Date.now() > end) throw new Error(`${what}没有等到：${JSON.stringify(value)}`)
    await wait(50)
  }
}

const headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json' }
// Writes to the board itself, leaving out what is saved beside it.
export const toBoard = list => list.filter(write => !/ \/api\/(selection|view-state)$/.test(write))
export const selected = value => value?.selectedShapes?.map(shape => shape.id).join() ?? null

// `query` adds to the address the app is opened at (as `&ui=studio`, #946).
export async function hostWindow({ browser, url, output, query = '' }) {
  const ask = (path, method = 'GET', body, more) => fetch(url + path, { method, headers: { ...headers, ...more }, body: body && JSON.stringify(body) })
  const { conversation } = await (await ask('/api/conversations/open', 'POST', { createNew: true, title: '合成宿主检查' })).json()
  const board = conversation.id, onBoard = (path, ...rest) => ask(`${path}?conversation=${board}`, ...rest)
  const api = async (...args) => (await onBoard(...args)).json()
  const change = async (operations, more) => onBoard('/api/canvas/operations', 'POST',
    { expectedRevision: (await api('/api/canvas')).revision, operations }, more)
  const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 100, h: 80 } })
  const drawn = await (await change([geo('a', 100, 100), geo('b', 400, 120), geo('c', 250, 400)])).json()
  if (!drawn.revision) throw new Error(`合成画板没画上：${JSON.stringify(drawn)}`)

  const opened = await newWebKitPage(browser), { page, playwright, context } = opened
  const run = script => page.executeJavaScript(script)
  // WebKit notes in the console every answer with an error status, which Electron's window did not pass on: kept
  // apart, for the check to hold them to the ones it brings about; and which request each answered (#711).
  const errors = [], failedLoads = [], answers = []
  playwright.on('console', message => {
    const text = message.text().slice(0, 500)
    if (message.type() === 'error' && text.startsWith('Failed to load resource: ')) failedLoads.push(text)
  })
  // Whatever else it says went wrong, but for a read that going to another page cut short (webkit-page.mjs).
  page.on('console-message', ({ level, message }) => { if (level === 'error') errors.push(message.slice(0, 500)) })
  playwright.on('response', response => {
    if (response.status() < 400) return
    answers.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
  })
  // Files the page downloads land in the check's folder (#398).
  const downloads = []
  playwright.on('download', async download => {
    const name = download.suggestedFilename(), path = join(output, name), failure = await download.failure()
    if (!failure) await download.saveAs(path)
    downloads.push({ name, state: failure ? 'failed' : 'completed', path })
  })
  // Every write the page sends to the local service, as "METHOD /path"; the requests that get no answer, as when the
  // local service is gone (#397), and when each one was turned away; how long the page's read of the board is held back.
  const writes = [], refusals = []
  let blocked = [], lateRead = 0
  await context.route(address => address.href.startsWith(url), route => {
    const method = route.request().method(), request = `${method} ${new URL(route.request().url()).pathname}`
    if (method !== 'GET') writes.push(request)
    if (request === 'GET /api/canvas' && lateRead) return void setTimeout(() => route.continue().catch(() => {}), lateRead)
    if (!blocked.includes(request)) return route.continue()
    refusals.push({ request, time: Date.now() })
    return route.abort()
  })

  // What is saved beside the board (#396), without the time it was saved; with `since` (a time in milliseconds), only
  // what was saved after it.
  const beside = async (kind, since = 0) => {
    const { updatedAt, ...value } = (await api(`/api/${kind}`))[kind === 'selection' ? 'selection' : 'viewState'] || {}
    return updatedAt && Date.parse(updatedAt) > since ? value : null
  }
  const mouse = (type, [x, y], more = {}) => page.sendInputEvent({ type, x, y, button: 'left', ...more })
  const it = {
    board, url, page, playwright, run, until, wait, api, ask, beside, writes, downloads, errors, failedLoads, answers,
    block: list => { blocked = list },
    delayReads: ms => { lateRead = ms },
    refused: request => refusals.filter(item => item.request === request).map(item => item.time),
    // The page has taken what was pressed and moved, and drawn twice since.
    async settle() {
      await page.settled()
      await run('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(0))))')
    },
    // What `read` gives once two looks in a row, two frames apart, are the same: what slides or grows has come to rest.
    async steady(read, what) {
      let last
      return until(async () => {
        const seen = JSON.stringify(await read()), same = seen === last
        last = seen
        await it.settle()
        return same && seen
      }, Boolean, what).then(JSON.parse)
    },
    count: selector => run(`document.querySelectorAll(${JSON.stringify(selector)}).length`),
    place: selector => run(`(r => r && [Math.round(r.left), Math.round(r.top)])(
      document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect())`),
    centre: selector => run(`(r => [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)])(
      document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`),
    press(at, path = [], modifiers = []) {
      mouse('mouseMove', at)
      mouse('mouseDown', at, { clickCount: 1, modifiers })
      for (const point of path) mouse('mouseMove', point, { modifiers: ['leftButtonDown'] })
      mouse('mouseUp', path.at(-1) || at, { clickCount: 1 })
    },
    undo() { for (const type of ['keyDown', 'keyUp']) page.sendInputEvent({ type, keyCode: 'z', modifiers: ['meta'] }) },
    // Where the local service keeps a shape now.
    async saved(id) {
      const shape = (await api('/api/canvas')).snapshot.store[id]
      return [Math.round(shape.x), Math.round(shape.y)]
    },
    // Someone else's change to the board, straight to the local service (#398).
    async elsewhere(operations) {
      const reply = await change(operations, { 'x-hicanvas-actor': 'remote:host-check' })
      if (!reply.ok) throw new Error(`别处的改动没存上：${reply.status}`)
    },
    async picture(name) { writeFileSync(join(output, `${name}.png`), (await page.capturePage()).toPNG()) },
    readDownload: ({ path }) => JSON.parse(readFileSync(path, 'utf8')),
    // Loaded, in 简体中文 whatever the computer's language (#548): its words are compared. Development mounts the editor
    // twice and drops the first, which can already show the board and even save what is selected on it, and a press it
    // takes is lost (#466): only the one that stays takes the cover away.
    async load() {
      await page.loadURL(`${url}/?conversation=${board}&lang=zh-cn${query}`)
      const [, shapes] = await until(async () => [await it.count('.hicanvas-new-editor-cover'), await it.count('.hicanvas-new-editor [data-shape-id]')],
        ([covered, drawn]) => !covered && drawn === 3, '新编辑器画出三个形状')
      return shapes
    },
    // Opened, and what is selected and the view saved beside the board.
    async open() {
      it.shapes = await it.load()
      it.openedSelection = selected(await until(() => beside('selection'), Boolean, '打开时存下选中'))
      it.openedCamera = (await until(() => beside('view-state'), Boolean, '打开时存下视角')).camera
      it.openWrites = toBoard(writes.splice(0))
    },
    close: () => opened.close(),
  }
  return it
}
