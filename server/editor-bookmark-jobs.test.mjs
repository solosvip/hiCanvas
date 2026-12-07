import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, describeEdit, executeCanvasCommands } from '../engine/index.js'
import { memoryHost } from './fixtures/editor-session-fixture.mjs'

const url = 'https://site.example.invalid/old', info = { title: '新标题', description: '描述', url }
const tick = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
async function setup(t, prepared = false) {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [
    ...Array.from({ length: 5 }, (_, n) => ({ type: 'insert_url', id: `shape:b${n}`, url })),
    { type: 'create_shape', shapeType: 'geo', id: 'shape:unrelated' },
  ]).snapshot
  const host = memoryHost(snapshot), session = await createEditorSession({ transport: host.transport, actor: 'ui:bookmarks' }), calls = []
  const ui = createCanvasInteraction({ session, boardId: 'synthetic-one', viewport: { w: 1000, h: 700 }, bookmarkMetadata: { [prepared ? 'prepareMetadata' : 'fetchMetadata'](value, options) {
    const gate = deferred(); calls.push({ url: value, ...options, ...gate }); return gate.promise
  } } })
  t.after(() => { ui.dispose(); session.dispose() })
  return { host, session, ui, calls }
}
const own = host => host.commits.filter(row => row.actor === 'ui:bookmarks')

test('换选择、相机和无关远端revision不丢弃，写回使用当前版本且只提交一次', async t => {
  const { ui, session, host, calls } = await setup(t)
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  ui.select('all'); ui.select('clear'); ui.setCamera({ x: 20, y: 30, z: 2 })
  await host.remote([{ type: 'update', id: 'shape:unrelated', changes: { x: 300 } }]); await session.refresh()
  calls[0].resolve(info)
  assert.equal((await pending).status, 'applied')
  assert.equal(calls[0].signal.aborted, false)
  assert.equal(own(host).length, 1); assert.equal(own(host)[0].expectedRevision, 'v1')
  assert.equal(own(host)[0].commands[0].type, 'set_bookmark_metadata')
})

for (const kind of ['target', 'asset', 'url', 'delete', 'lock', 'hide', 'restore']) test(`目标变化使迟到结果永久失效：${kind}`, async t => {
  const { ui, session, host, calls } = await setup(t), shape = session.store.get('shape:b0')
  const pending = ui.bookmark({ type: 'refresh', id: shape.id })
  const changes = kind === 'asset' ? { type: 'update', id: shape.props.assetId, changes: { props: { title: '别人改过' } } }
    : kind === 'delete' ? { type: 'delete', ids: [shape.id] }
    : { type: 'update', id: shape.id, changes: kind === 'url' ? { props: { url: 'https://changed.example.invalid/' } } : kind === 'lock' ? { isLocked: true } : kind === 'hide' ? { opacity: 0 } : { x: 300 } }
  await host.remote([changes]); await session.refresh()
  if (kind === 'restore') { await host.remote([{ type: 'update', id: shape.id, changes: { x: shape.x } }]); await session.refresh() }
  assert.equal(calls[0].signal.aborted, true)
  calls[0].resolve(info); await pending; await tick()
  assert.equal(own(host).length, 0)
})

test('结果等无关手势结束后提交，不取消或截断用户手势', async t => {
  const { ui, session, host, calls } = await setup(t)
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  session.beginGesture(); session.preview([{ type: 'update', id: 'shape:unrelated', changes: { x: 120 } }])
  calls[0].resolve(info); await tick()
  assert.equal(own(host).length, 0); assert.equal(session.state.get().isGestureActive, true)
  await session.commitGesture()
  assert.equal((await pending).status, 'applied')
  assert.equal(session.store.get('shape:unrelated').x, 120)
  assert.equal(own(host).length, 2)
})

test('提交409只发一次，读取新事实后不换revision重发旧结果', async t => {
  const { ui, session, host, calls } = await setup(t), requests = []
  const commit = host.transport.commit
  host.transport.commit = request => { requests.push(request); return commit(request) }
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  await host.remote([{ type: 'update', id: 'shape:unrelated', changes: { x: 500 } }], { broadcast: false })
  calls[0].resolve(info)
  assert.equal((await pending).status, 'failed')
  assert.equal(requests.length, 1); assert.equal(session.state.get().revision, 'v1')
  assert.equal(own(host).length, 0)
})

test('显式取消、替代任务和dispose均丢弃晚到成功/失败，不覆盖新提示', async t => {
  const { ui, host, calls } = await setup(t)
  const first = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  ui.bookmark({ type: 'cancel', id: 'shape:b0' }); assert.equal(calls[0].signal.aborted, true)
  const second = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[1].resolve(info); await second
  const notice = ui.state.get().lastNotice
  calls[0].reject(new Error('OLD failure')); await first; await tick()
  assert.deepEqual(ui.state.get().lastNotice, notice); assert.equal(own(host).length, 1)
  const third = ui.bookmark({ type: 'refresh', id: 'shape:b1' })
  ui.dispose(); calls[2].resolve(info); await third; await tick()
  assert.equal(calls[2].signal.aborted, true); assert.equal(own(host).length, 1)
})

test('最多4个任务，满时零新增请求；取消后可手动重试，不自动排队', async t => {
  const { ui, calls } = await setup(t)
  const pending = Array.from({ length: 4 }, (_, n) => ui.bookmark({ type: 'refresh', id: `shape:b${n}` }))
  assert.equal((await ui.bookmark({ type: 'refresh', id: 'shape:b4' })).status, 'unavailable')
  assert.equal(calls.length, 4)
  ui.bookmark({ type: 'cancel', id: 'shape:b0' }); await tick(); assert.equal(calls.length, 4)
  const last = ui.bookmark({ type: 'refresh', id: 'shape:b4' }); assert.equal(calls.length, 5)
  ui.dispose(); await Promise.all([...pending, last])
})

test('同一目标新刷新废弃旧代次，迟到成功不能覆盖新结果', async t => {
  const { ui, session, calls, host } = await setup(t)
  const old = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  const latest = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  assert.equal(calls[0].signal.aborted, true)
  calls[1].resolve({ ...info, title: '最新标题' }); await latest
  calls[0].resolve({ ...info, title: '过期标题' }); await old; await tick()
  assert.equal(session.store.get(session.store.get('shape:b0').props.assetId).props.title, '最新标题')
  assert.equal(own(host).length, 1)
})

test('祖先改动后恢复也永久失效，别的画板会话不接纳已销毁任务', async t => {
  const { ui, session, calls, host } = await setup(t)
  await host.remote([{ type: 'group_shapes', ids: ['shape:b0', 'shape:unrelated'], groupId: 'shape:parent' }]); await session.refresh()
  const group = session.store.get('shape:parent')
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  await host.remote([{ type: 'update', id: group.id, changes: { isLocked: true } }]); await session.refresh()
  await host.remote([{ type: 'update', id: group.id, changes: { isLocked: false } }]); await session.refresh()
  calls[0].resolve(info); await pending; assert.equal(calls[0].signal.aborted, true); assert.equal(own(host).length, 0)
  const gone = ui.bookmark({ type: 'refresh', id: 'shape:b1' })
  ui.dispose()
  const next = createCanvasInteraction({ session, boardId: 'synthetic:two', viewport: { w: 1000, h: 700 } })
  t.after(() => next.dispose())
  calls[1].resolve(info); await gone; await tick()
  assert.equal(own(host).length, 0); assert.deepEqual(next.state.get().bookmarkJobs, [])
})

test('空结果和重复结果零提交；多个就绪结果依次使用最新确认版本', async t => {
  const { ui, calls, host } = await setup(t)
  const empty = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[0].resolve({ title: '', description: '', url }); assert.equal((await empty).status, 'unchanged')
  assert.equal(own(host).length, 0)
  const a = ui.bookmark({ type: 'refresh', id: 'shape:b0' }), b = ui.bookmark({ type: 'refresh', id: 'shape:b1' })
  calls[1].resolve(info); calls[2].resolve(info)
  await Promise.all([a, b]); assert.deepEqual(own(host).map(row => row.expectedRevision), ['v0', 'v1'])
  const duplicate = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[3].resolve(info); assert.equal((await duplicate).status, 'unchanged')
  assert.equal(own(host).length, 2)
})

test('可选媒体准备端口只提交本地媒体补丁；释放句柄不进命令且成功后只释放一次', async t => {
  const { ui, session, calls, host } = await setup(t, true)
  let released = 0
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  assert.equal(calls.length, 1)
  calls[0].resolve({ metadata: info, media: { image: { status: 'ready', src: '/c/synthetic-one/assets/new-media-import-preview.png' }, favicon: { status: 'failed' } }, release: async () => { released++ } })
  assert.equal((await pending).status, 'applied')
  const asset = session.store.get(session.store.get('shape:b0').props.assetId)
  assert.equal(asset.props.image, '/c/synthetic-one/assets/new-media-import-preview.png')
  assert.equal(released, 1)
  assert.deepEqual(own(host)[0].commands[0].media, { image: '/c/synthetic-one/assets/new-media-import-preview.png' })
  assert.equal(Object.hasOwn(own(host)[0].commands[0], 'release'), false)
  ui.dispose(); await tick(); assert.equal(released, 1)
})

const preparedInfo = release => ({ metadata: info, media: { image: { status: 'absent' }, favicon: { status: 'failed' } }, release })
for (const end of ['cancel-before-ready', 'cancel-ready', 'stale', 'unchanged', 'conflict']) test(`媒体释放覆盖${end}，不增加清图事务`, async t => {
  const { ui, session, calls, host } = await setup(t, true)
  let released = 0
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  if (end === 'cancel-before-ready') ui.bookmark({ type: 'cancel', id: 'shape:b0' })
  if (end === 'cancel-ready') session.beginGesture()
  if (end === 'stale') { await host.remote([{ type: 'update', id: 'shape:b0', changes: { x: 20 } }]); await session.refresh() }
  if (end === 'conflict') await host.remote([{ type: 'update', id: 'shape:unrelated', changes: { x: 20 } }], { broadcast: false })
  const result = preparedInfo(async () => { released++ })
  if (end === 'unchanged') result.metadata = { title: '', description: '', url }
  calls[0].resolve(result); await tick()
  if (end === 'cancel-ready') { ui.bookmark({ type: 'cancel', id: 'shape:b0' }); session.cancelGesture() }
  await pending; await tick()
  assert.equal(released, 1)
  assert.equal(own(host).length, 0)
})

test('存上以后临时文件没清干净：书签照样存上，编辑层自己提示一次（正式宿主不另报，#410）', async t => {
  const { ui, calls, host } = await setup(t, true)
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[0].resolve(preparedInfo(async () => { throw new Error('还剩 1 个临时文件') }))
  const result = await pending
  assert.deepEqual([result.status, result.cleanupFailed], ['applied', true])
  assert.equal(own(host).length, 1)
  // One sentence, without 「。；」, said in the 界面语言 where it is shown (#542).
  const notice = ui.state.get().lastNotice
  assert.deepEqual([notice.source, notice.message], ['bookmark', '书签文字已读取，部分图片未能读取；本次临时文件未完全清理，请稍后重试。'])
  assert.equal(describeEdit(notice, 'en'),
    'The bookmark’s text was read, but some of its images couldn’t be; some temporary files weren’t cleared. Try again later.')
})

test('销毁窗口时不抢先释放提交中的资源，等待本机保存最终结果再收尾', async t => {
  const { ui, calls, host } = await setup(t, true), reached = deferred(), gate = deferred()
  const commit = host.transport.commit
  host.transport.commit = async request => { reached.resolve(); await gate.promise; return commit(request) }
  t.after(() => gate.resolve())
  let released = 0
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[0].resolve(preparedInfo(async () => { released++ }))
  await reached.promise; ui.dispose(); await tick()
  assert.equal(released, 0)
  gate.resolve(); assert.equal((await pending).status, 'applied')
  assert.equal(released, 1); assert.equal(own(host).length, 1)
})

test('媒体失败只给固定合并提示，成功文字/另一格仍一次保存；上传失败则两格不写', async t => {
  for (const uploadFailed of [false, true]) {
    const { ui, calls, host } = await setup(t, true)
    const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
    calls[0].resolve({ ...preparedInfo(async () => {}), media: uploadFailed ? null : { image: { status: 'ready', src: '/c/synthetic-one/assets/new-media-import-preview.png' }, favicon: { status: 'failed' } }, notices: uploadFailed ? ['upload_failed'] : ['media_unavailable'] })
    assert.equal((await pending).status, 'applied')
    assert.match(ui.state.get().lastNotice.message, uploadFailed ? /图片未能保存/ : /部分图片未能读取/)
    assert.equal(own(host).length, 1)
    assert.deepEqual(own(host)[0].commands[0].media, uploadFailed ? undefined : { image: '/c/synthetic-one/assets/new-media-import-preview.png' })
  }
})
test('准备与ready等待共用一分钟，到期只清准备文件、不截断用户手势', async t => {
  const { ui, session, calls, host } = await setup(t, true)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let released = 0
  session.beginGesture()
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[0].resolve(preparedInfo(async () => { released++ })); await tick()
  t.mock.timers.tick(60000)
  assert.equal((await pending).status, 'failed'); assert.equal(released, 1)
  assert.equal(calls[0].signal.aborted, true); assert.equal(session.state.get().isGestureActive, true)
  assert.equal(own(host).length, 0); session.cancelGesture()
})
test('主机已保存但回执丢失时只释放凭证，不额外发清图或重试写入', async t => {
  const { ui, session, calls, host } = await setup(t, true), commit = host.transport.commit
  let released = 0, requests = 0
  host.transport.commit = async request => { requests++; await commit(request); throw new TypeError('lost acknowledgement') }
  const pending = ui.bookmark({ type: 'refresh', id: 'shape:b0' })
  calls[0].resolve(preparedInfo(async () => { released++ }))
  assert.equal((await pending).status, 'failed'); assert.equal(released, 1); assert.equal(requests, 1)
  assert.equal(own(host).length, 1); assert.equal(session.state.get().revision, 'v1')
  assert.match(ui.state.get().lastNotice.message, /保存结果未能确认/)
})
