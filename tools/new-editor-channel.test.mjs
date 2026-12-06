import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvasMiddleware } from '../server/routes.mjs'
import { createImageMiddleware } from '../server/image-routes.mjs'
import { createConversations } from '../server/conversations.mjs'
import { createEditorSession } from '../engine/index.js'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasChannel } from '../src/new-editor/channel.js'
import { shape } from '../server/fixtures/editor-session-fixture.mjs'

// #395: the new editor's runtime on the product's own channel and the real local service,
// with a synthetic board in .scratch.

async function service(t) {
  const root = await mkdtemp(join(process.cwd(), '.scratch/new-editor-channel-'))
  // The board's routes and the image model's on one workspace, as the local service has them.
  const workspace = createConversations(root), settingsDir = join(root, 'settings')
  const canvas = createCanvasMiddleware({ workspace, settingsDir }), images = createImageMiddleware({ workspace, settingsDir })
  const middleware = (req, res, next) => images(req, res, () => canvas(req, res, next))
  let server = null, port = 0
  async function start() {
    server = createServer((req, res) => middleware(req, res, () => { res.writeHead(404); res.end() }))
    server.listen(port, '127.0.0.1'); await once(server, 'listening')
    port = server.address().port
  }
  async function stop() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
  await start()
  t.after(async () => { await stop(); await images.waitForIdle(); await canvas.close(); await rm(root, { recursive: true, force: true }) })
  const base = () => `http://127.0.0.1:${port}`
  const api = async (path, method = 'GET', body) => (await fetch(base() + path, {
    method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  })).json()
  const { conversation } = await api('/api/conversations/open', 'POST', { createNew: true, title: '合成通道回归' })
  const url = path => `${base()}${path}?conversation=${conversation.id}`
  return { api, start, stop, id: conversation.id, url, saved: async () => (await api(`/api/canvas?conversation=${conversation.id}`)).snapshot.store }
}
const quiet = { EventSource: class { addEventListener() {} removeEventListener() {} close() {} }, onDeleted: () => {} }

test('新编辑器经产品通道在真的本机服务上保存、撤销、重做，别人的改动刷新后进来', async t => {
  const host = await service(t)
  const channel = createCanvasChannel({ url: host.url, ...quiet }), read = channel.read
  let reads = 0
  channel.read = () => { reads++; return read() }
  const session = await createEditorSession({ transport: channel, actor: 'ui:channel-test' })
  t.after(() => session.dispose())
  await session.commitCommands([shape('a')], { expectedRevision: session.state.get().revision })
  assert.ok((await host.saved())['shape:a'])
  await session.undo()
  assert.equal((await host.saved())['shape:a'], undefined)
  await session.redo()
  assert.ok((await host.saved())['shape:a'])
  // Nothing left to redo: refused as empty, with no error for the window to show and no read
  // back (the window is already on the latest board, #415).
  const readsBefore = reads
  await assert.rejects(session.redo(), error => error.code === 'history-empty')
  assert.equal(session.state.get().lastError, null)
  assert.equal(reads, readsBefore)
  const { revision } = await host.api(`/api/canvas?conversation=${host.id}`)
  await host.api(`/api/canvas/operations?conversation=${host.id}`, 'POST', { expectedRevision: revision, operations: [shape('other')] })
  await session.refresh()
  assert.ok(session.store.has('shape:other'))
})

test('本机服务停了：这一笔留在窗口里记为没保存；服务回来后下一笔连同它一起存上', async t => {
  const host = await service(t)
  const session = await createEditorSession({ transport: createCanvasChannel({ url: host.url, ...quiet }), actor: 'ui:channel-test' })
  t.after(() => session.dispose())
  await host.stop()
  session.beginGesture(); session.preview([shape('a')])
  const reply = await session.commitGesture()
  assert.equal(reply.unsaved.code, 'unreachable')
  assert.ok(session.store.has('shape:a'))
  await host.start()
  session.beginGesture(); session.preview([shape('b')])
  await session.commitGesture()
  const saved = await host.saved()
  assert.ok(saved['shape:a'] && saved['shape:b'])
  assert.equal(session.state.get().pending, null)
})

test('选中和视角存在画板旁边：真的本机服务收下、读得回来，AI 读选中的接口拿到的就是存进去的', async t => {
  const host = await service(t)
  const channel = createCanvasChannel({ url: host.url, ...quiet })
  const board = async () => (await host.api(`/api/canvas?conversation=${host.id}`)).revision
  const before = await board()
  assert.equal(await channel.readView(), null)
  const view = { version: 1, currentPageId: 'page:page', camera: { x: -30, y: 12.5, z: 0.75 }, updatedAt: '2026-12-04T00:00:00.000Z' }
  await channel.saveView(view)
  assert.deepEqual(await channel.readView(), view)
  const selection = { selectedShapes: [{ id: 'shape:a', type: 'geo' }], updatedAt: '2026-12-04T00:00:00.000Z' }
  await channel.saveSelection(selection)
  assert.deepEqual((await host.api(`/api/selection?conversation=${host.id}`)).selection, selection)
  assert.equal(await board(), before, '画板没变')
  await assert.rejects(channel.saveView({ camera: { x: 0 } }), error => error.code === 'rejected')
})

// #443: what the image toolbar's annotation buttons send, taken by the real service.
test('按标注的三个请求在真的本机服务上：截图存进画板的资料，请求交给 Agent；没有生图模型时生图任务被拒并说明原因', async t => {
  const host = await service(t)
  const channel = createCanvasChannel({ url: host.url, ...quiet })
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const saved = await channel.saveReference({ anchorShapeId: 'shape:a', fileName: 'image-annotation-html-x.png', dataUrl: png, mimeType: 'image/png' })
  assert.equal(saved.mimeType, 'image/png')
  assert.match(saved.src, new RegExp(`^/c/${host.id}/assets/`))
  const content = [
    { type: 'text', text: '按标注生成 AI HTML' }, { type: 'image', data: png.split(',')[1], mimeType: 'image/png', _meta: { cowartAnnotationHtml: true } },
  ]
  const { request } = await channel.askAgent({ prompt: '按标注生成 AI HTML', content, clientRequestId: 'annotation-1', context: { promptType: 'annotation_html' } })
  assert.deepEqual((await channel.agentRequests()).map(({ id }) => id), [request.id])
  const { revision } = await channel.read()
  await assert.rejects(channel.submitImageJob({ expectedRevision: revision, requests: [{ prompt: '按标注修改', references: [png] }] }),
    error => error.message === '请先在“设置”中添加并选择生图模型。' && error.code === 'rejected')
  assert.equal((await channel.read()).revision, revision, '画板没变')
})

// #443 part 5: a slide set's 导出, taken by the real service: its files saved among the board's exports
// in a folder of their own (another of the same name the next time); its pages, made ready by the
// service, with the player's script and the online addresses they still need.
test('幻灯片导出的两个请求在真的本机服务上：文件存进画板的导出文件夹，同名另起；页面打包好并说出要联网的资源', async t => {
  const host = await service(t)
  const channel = createCanvasChannel({ url: host.url, board: () => host.id, ...quiet })
  const html = '<!doctype html><html><body><img src="https://pictures.example/a.png"><p>页</p></body></html>'
  const prepared = await channel.prepareSlides([{ html }])
  assert.equal(prepared.pages.length, 1)
  assert.match(prepared.pages[0], /<p>页<\/p>/)
  assert.match(prepared.playerScript, /hiCanvasOfflineSlides/)
  assert.deepEqual(prepared.externalResources, ['https://pictures.example/a.png'])
  const file = { dataUrl: `data:text/html;base64,${Buffer.from('<p>1</p>').toString('base64')}`, directoryName: '发布会', fileName: 'page-01.html',
    subdirectory: 'pages', mimeType: 'text/html', overwrite: true, uniqueDirectory: true }
  const first = await channel.saveExport(file), second = await channel.saveExport(file)
  assert.deepEqual([first.directoryName, second.directoryName], ['发布会', '发布会-2'])
  assert.match(first.filePath, new RegExp(`conversations/${host.id}/exports/发布会/pages/page-01\\.html$`))
  assert.equal(await readFile(first.filePath, 'utf8'), '<p>1</p>')
})

// One reply to a fetch: a function is called (and may throw), 'hang' never answers, and
// { status, body } answers so; with body 'hang' the status comes but the body never does.
function answer(reply, init) {
  let reject
  const never = () => init.signal.addEventListener('abort', () => reject(init.signal.reason))
  if (typeof reply === 'function') return reply()
  if (reply === 'hang') return new Promise((_, fail) => { reject = fail; never() })
  if (reply.body === 'hang') {
    return new Response(new ReadableStream({ start(stream) { reject = error => stream.error(error); never() } }), { status: reply.status })
  }
  return new Response(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body), { status: reply.status })
}
// A fetch that answers each call with the next of `replies`, and notes what was asked.
function scripted(replies) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body), headers: init.headers })
    return answer(replies.shift(), init)
  }
  return { calls, fetch }
}

test('失败按约定标出原因：连不上、超时、服务端出错算没答复，409 冲突或没东西可撤销，其余按服务端原因或被拒', async () => {
  const cases = [
    [() => { throw new TypeError('fetch failed') }, 'unreachable'],
    ['hang', 'unreachable'],
    [{ status: 500, body: { error: '本机资料无法完整读取或保存' } }, 'unreachable'],
    [{ status: 502, body: '<html>bad gateway</html>' }, 'unreachable'],
    [{ status: 409, body: { error: '版本已改变' } }, 'conflict'],
    [{ status: 409, body: { error: '无法撤销：记录已被修改', code: 'conflict' } }, 'conflict'],
    [{ status: 409, body: { error: '无法撤销：该操作者没有可撤销的事务。', code: 'history-empty' } }, 'history-empty'],
    [{ status: 400, body: { error: '幻灯片排版已锁定', code: 'slides-layout-locked' } }, 'slides-layout-locked'],
    [{ status: 400, body: { error: '命令无效' } }, 'rejected'],
    [{ status: 413, body: 'too large' }, 'rejected'],
    [{ status: 409, body: 'hang' }, 'conflict'],
    [{ status: 400, body: 'hang' }, 'rejected'],
    [{ status: 200, body: 'hang' }, 'unreachable'],
  ]
  for (const [reply, code] of cases) {
    const { fetch } = scripted([reply]), channel = createCanvasChannel({ url: path => path, fetch, timeoutMs: 30, ...quiet })
    await assert.rejects(channel.commit({ expectedRevision: '1', commands: [shape('a')], actor: 'ui:x' }), error => error.code === code, code)
  }
})

// Reads always answer with an empty board; every write gets `failure`.
function failingWrites(failure) {
  const board = { snapshot: createCanvasSnapshot(), revision: '1' }
  return async (url, init) => init.method === 'POST' ? answer(failure, init) : new Response(JSON.stringify(board), { status: 200 })
}

test('运行时拿到通道的标注后的结局：超时和 500 这一笔留在画面上记为没保存，409 和 400 放弃这一笔', async () => {
  const cases = [
    ['hang', 'unreachable'], [{ status: 500, body: { error: '本机资料无法完整读取或保存' } }, 'unreachable'],
    [{ status: 409, body: { error: '版本已改变' } }, 'conflict'], [{ status: 400, body: { error: '命令无效' } }, 'rejected'],
  ]
  for (const [failure, code] of cases) {
    const channel = createCanvasChannel({ url: path => path, fetch: failingWrites(failure), timeoutMs: 30, ...quiet })
    const session = await createEditorSession({ transport: channel, actor: 'ui:outcomes' })
    session.beginGesture(); session.preview([shape('a')])
    const reply = await session.commitGesture().catch(error => ({ error }))
    const kept = code === 'unreachable'
    assert.equal(session.store.has('shape:a'), kept, code)
    assert.equal(session.state.get().pending?.reason ?? null, kept ? 'unsaved' : null, code)
    assert.equal(kept ? reply.unsaved.code : reply.error.code, code)
    session.dispose()
  }
})

test('回执来了但读不出来、地址本身出错：不带原因，让运行时读回去核对；画板被删时通知界面', async () => {
  const unreadable = createCanvasChannel({ url: path => path, fetch: scripted([{ status: 200, body: 'not json' }]).fetch, ...quiet })
  await assert.rejects(unreadable.commit({ expectedRevision: '1', commands: [shape('a')] }), error => error.code === undefined)
  const nowhere = createCanvasChannel({ url: () => { throw new Error('没有打开的画板') }, fetch: scripted([]).fetch, ...quiet })
  await assert.rejects(nowhere.read(), error => error.code === undefined && error.message === '没有打开的画板')
  let deleted = 0
  const fetch = scripted([{ status: 410, body: { error: '画板已删除' } }]).fetch
  const gone = createCanvasChannel({ url: path => path, fetch, ...quiet, onDeleted: () => { deleted++ } })
  await assert.rejects(gone.read(), error => error.code === 'rejected' && error.status === 410)
  assert.equal(deleted, 1)
})

test('请求的去处和内容：命令走 operations，粘贴走剪贴板接口，带操作者；撤销重做带版本', async () => {
  const ok = { status: 200, body: { revision: '2' } }, { calls, fetch } = scripted([ok, ok, ok, ok, ok, ok, ok, ok])
  const channel = createCanvasChannel({ url: path => `/board${path}`, fetch, ...quiet })
  await channel.commit({ expectedRevision: '1', commands: [shape('a')], actor: 'ui:x', recordBasis: { 'shape:a': null } })
  await channel.commit({ expectedRevision: '2', commands: [{ type: 'paste_content', content: {} }], actor: 'ui:x' })
  await channel.undo({ expectedRevision: '3', actor: 'ui:x' })
  await channel.redo({ expectedRevision: '4', actor: 'ui:x' })
  await channel.copyContent({ ids: ['shape:a'], expectedRevision: '5' })
  await channel.saveView({ version: 1 })
  await channel.saveSelection({ selectedShapes: [] })
  await channel.forgetHistory('ui:x')
  assert.deepEqual(calls.map(call => [call.method, call.url]), [
    ['POST', '/board/api/canvas/operations'], ['POST', '/board/api/canvas/clipboard/paste'],
    ['POST', '/board/api/canvas/undo'], ['POST', '/board/api/canvas/redo'], ['POST', '/board/api/canvas/clipboard/copy'],
    ['PUT', '/board/api/view-state'], ['PUT', '/board/api/selection'], ['DELETE', '/board/api/canvas/history']])
  // Only this window's undo history goes (#398).
  assert.equal(calls[7].headers['x-hicanvas-actor'], 'ui:x')
  assert.equal(calls[5].headers['x-hicanvas-actor'], undefined, '旁路不算谁的编辑')
  assert.deepEqual(calls[0].body, { expectedRevision: '1', operations: [shape('a')], recordBasis: { 'shape:a': null } })
  assert.deepEqual(calls[1].body.commands, [{ type: 'paste_content', content: {} }])
  assert.deepEqual(calls.slice(0, 4).map(call => call.headers['x-hicanvas-actor']), ['ui:x', 'ui:x', 'ui:x', 'ui:x'])
  // Saves, undo and redo also ask what is left to undo and redo, for the buttons (#439); the side
  // routes do not.
  assert.deepEqual(calls.map(call => call.headers['x-hicanvas-history'] ?? null), ['1', '1', '1', '1', null, null, null, '1'])
  assert.deepEqual(calls[2].body, { expectedRevision: '3' })
  assert.ok(calls.every(call => call.headers['x-hicanvas-client'] === '1'))
})

test('订阅：每次保存都通知；每次连上（含断线重连）也通知一次，补上没在听时的改动；取消后关掉连接', () => {
  const sources = []
  class FakeSource {
    constructor(url) { this.url = url; this.listeners = {}; this.closed = false; sources.push(this) }
    addEventListener(type, listener) { this.listeners[type] = listener }
    removeEventListener(type) { delete this.listeners[type] }
    close() { this.closed = true }
  }
  let changes = 0
  const stop = createCanvasChannel({ url: path => `/board${path}`, EventSource: FakeSource, onDeleted: () => {} }).subscribe(() => { changes++ })
  const [source] = sources
  assert.equal(source.url, '/board/api/canvas-events')
  source.listeners['canvas-changed']({ data: JSON.stringify({ connected: true }) })
  source.listeners['canvas-changed']({ data: JSON.stringify({ revision: '3' }) })
  source.listeners['canvas-changed']({ data: JSON.stringify({ connected: true }) })
  assert.equal(changes, 3)
  stop()
  assert.equal(source.closed, true)
  assert.equal(source.listeners['canvas-changed'], undefined)
})

test('画板被删：听着的时候马上通知；连接断了就读一次画板，删了才通知，只是连不上不通知（#399）', async () => {
  const sources = []
  class FakeSource {
    constructor(url) { this.url = url; this.listeners = {}; this.closed = false; sources.push(this) }
    addEventListener(type, listener) { this.listeners[type] = listener }
    removeEventListener(type) { delete this.listeners[type] }
    close() { this.closed = true }
  }
  let deleted = 0
  const { calls, fetch } = scripted([() => { throw new TypeError('fetch failed') }, { status: 410, body: { error: '画板已删除' } }])
  const channel = createCanvasChannel({ url: path => `/board${path}`, fetch, EventSource: FakeSource, onDeleted: () => { deleted++ } })
  const stop = channel.subscribe(() => {})
  const [source] = sources
  source.listeners['canvas-deleted']({ data: '{}' })
  assert.equal(deleted, 1)
  source.listeners.error({})
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(deleted, 1, '本机服务只是没回应')
  source.listeners.error({})
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(deleted, 2, '读画板得到 410')
  assert.deepEqual(calls.map(call => [call.method, call.url]), [['GET', '/board/api/canvas'], ['GET', '/board/api/canvas']])
  stop()
  assert.deepEqual([source.closed, Object.keys(source.listeners)], [true, []])
})

test('连接断了只读一次画板，读着时又断就读完再补一次；不听以后不读也不通知（#399）', async () => {
  const sources = []
  class FakeSource {
    constructor() { this.listeners = {}; sources.push(this) }
    addEventListener(type, listener) { this.listeners[type] = listener }
    removeEventListener(type) { delete this.listeners[type] }
    close() {}
  }
  const answers = [], calls = []
  const fetch = async (url, init) => { calls.push(url); return new Promise(resolve => answers.push(resolve)).then(reply => answer(reply, init)) }
  let deleted = 0
  const channel = createCanvasChannel({ url: path => `/board${path}`, fetch, EventSource: FakeSource, onDeleted: () => { deleted++ } })
  const stop = channel.subscribe(() => {})
  const [source] = sources, lost = source.listeners.error, gone = source.listeners['canvas-deleted']
  lost({})
  lost({})
  lost({})
  assert.equal(calls.length, 1)
  answers[0]({ status: 200, body: { revision: '1', snapshot: {} } })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(calls.length, 2, '读着时又断过，补读一次')
  answers[1]({ status: 200, body: { revision: '1', snapshot: {} } })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(calls.length, 2)
  stop()
  lost({})
  gone({})
  assert.deepEqual([calls.length, deleted], [2, 0])
})

test('读画板请求的状态：只读，取回请求列表（#399）', async () => {
  const { calls, fetch } = scripted([{ status: 200, body: { requests: [{ id: 'a', status: 'working' }] } }, { status: 200, body: {} }])
  const channel = createCanvasChannel({ url: path => `/board${path}`, fetch, ...quiet })
  assert.deepEqual(await channel.agentRequests(), [{ id: 'a', status: 'working' }])
  assert.deepEqual(await channel.agentRequests(), [])
  const read = ['GET', '/board/api/agent/requests', undefined]
  assert.deepEqual(calls.map(call => [call.method, call.url, call.body]), [read, read])
})
