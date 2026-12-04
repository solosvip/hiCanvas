import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { memoryHost, shape, update, snapshotOf, unreachable } from './fixtures/editor-session-fixture.mjs'

// Gestures the server has not taken stay in the window (#394, ADR 0018).
async function open(t, snapshot) {
  const host = memoryHost(snapshot), commit = host.transport.commit
  let down = false
  // The channel says the request got no answer, as the product channel does (#395).
  host.transport.commit = async request => { if (down) throw unreachable(); return commit(request) }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:unsaved-test' })
  t.after(() => session.dispose())
  return { host, session, down: value => { down = value } }
}
const draw = async (session, ...commands) => { session.beginGesture(); session.preview(commands); return session.commitGesture() }
const brief = session => { const { reason, records } = session.state.get().pending; return { reason, records } }
const mine = host => host.commits.filter(c => c.actor === 'ui:unsaved-test')

test('服务没有回应时手势留在画面上，记为没保存；重试后存上', async t => {
  const { host, session, down } = await open(t)
  down(true)
  const reply = await draw(session, shape('a'))
  assert.equal(reply.unsaved.message, '本机服务没有回应')
  assert.deepEqual(brief(session), { reason: 'unsaved', records: 1 })
  assert.match(session.state.get().lastError.message, /没有回应/)
  assert.ok(session.store.has('shape:a'))
  assert.equal(session.state.get().isGestureActive, false)
  assert.equal(mine(host).length, 0)
  down(false)
  await session.retry()
  assert.equal(session.state.get().pending, null)
  assert.equal(session.state.get().lastError, null)
  assert.ok(host.current().snapshot.store['shape:a'])
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('没保存时接着画，下一次手势连同没保存的一起提交成一次', async t => {
  const { host, session, down } = await open(t)
  down(true)
  await draw(session, shape('a'))
  down(false)
  await draw(session, shape('b'))
  assert.equal(mine(host).length, 1)
  assert.deepEqual(mine(host)[0].commands.map(c => c.record?.id).sort(), ['shape:a', 'shape:b'])
  assert.equal(session.state.get().pending, null)
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('放弃没保存的改动回到服务端版本；取消新手势时没保存的照样显示', async t => {
  const { host, session, down } = await open(t)
  down(true)
  await draw(session, shape('a'))
  session.beginGesture()
  session.preview([shape('b')])
  session.cancelGesture()
  assert.ok(session.store.has('shape:a'))
  assert.equal(session.store.has('shape:b'), false)
  session.discardPending()
  assert.equal(session.state.get().pending, null)
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('别人的改动照样收进来，没保存的放在上面；读也读不到时画面不变', async t => {
  const { host, session, down } = await open(t)
  down(true)
  await draw(session, shape('a'))
  await host.remote([shape('other')])
  await session.whenIdle()
  assert.ok(session.store.has('shape:a') && session.store.has('shape:other'))
  assert.equal(session.state.get().pending.reason, 'unsaved')
  const read = host.transport.read
  host.transport.read = async () => { throw new Error('读不到') }
  assert.ok((await draw(session, shape('b'))).unsaved)
  host.transport.read = read
  assert.ok(session.store.has('shape:b'))
  assert.deepEqual(brief(session), { reason: 'unsaved', records: 2 })
})

test('回执丢在保存之后：不记成没保存，也不重复提交', async t => {
  const host = memoryHost(), commit = host.transport.commit
  host.transport.commit = async request => { await commit(request); throw new Error('回执丢失') }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:unsaved-test' })
  t.after(() => session.dispose())
  const reply = await draw(session, shape('a'))
  assert.equal(reply.unsaved, undefined)
  assert.equal(session.state.get().pending, null)
  assert.equal(session.state.get().lastError, null)
  assert.equal(host.commits.length, 1)
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('连同没保存的一起提交、回执丢在保存之后：认出已经存上，不留成没保存', async t => {
  const host = memoryHost(), commit = host.transport.commit
  let mode = 'down'
  host.transport.commit = async request => {
    if (mode === 'down') throw unreachable()
    await commit(request)
    throw new Error('回执丢失')
  }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:unsaved-test' })
  t.after(() => session.dispose())
  await draw(session, shape('a'))
  mode = 'lost'
  assert.equal((await draw(session, shape('b'))).unsaved, undefined)
  assert.equal(session.state.get().pending, null)
  assert.equal(host.commits.length, 1)
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('只这一次手势冲突时照旧放弃它（ADR 0009），不记成没保存', async t => {
  const seed = executeCanvasCommands(createCanvasSnapshot(), [shape('shared')]).snapshot
  const { host, session } = await open(t, seed)
  host.beforeCommit(async () => { host.beforeCommit(null); await host.remote([update('shared', { y: 99 })], { broadcast: false }) })
  await assert.rejects(draw(session, update('shared', { x: 25 })), error => error.code === 'conflict')
  assert.equal(session.state.get().pending, null)
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('之前没保存的改动和别人冲突：画面停在本地版本给宿主备份，命令和撤销先拒绝，放弃后加载最新版', async t => {
  const seed = executeCanvasCommands(createCanvasSnapshot(), [shape('shared')]).snapshot
  const { host, session, down } = await open(t, seed)
  down(true)
  await draw(session, update('shared', { x: 25 }))
  const local = snapshotOf(session)
  await host.remote([update('shared', { y: 99 })])
  await session.whenIdle()
  assert.equal(session.state.get().pending.reason, 'conflict')
  assert.equal(session.state.get().lastError.code, 'conflict')
  // The same object, so the host can tell the stuck work's error from any other (#397).
  assert.equal(session.state.get().lastError, session.state.get().pending.error)
  assert.deepEqual(snapshotOf(session), local)
  assert.equal(session.state.get().revision, host.current().revision)
  assert.throws(() => session.commitCommands([shape('x')]), error => error.code === 'pending')
  await assert.rejects(session.undo(), error => error.code === 'pending')
  await assert.rejects(session.redo(), error => error.code === 'pending')
  // Still drawing on the local version; trying again still meets the conflict.
  down(false)
  assert.equal((await draw(session, shape('later'))).unsaved.code, 'conflict')
  assert.deepEqual(brief(session), { reason: 'conflict', records: 2 })
  assert.equal(session.state.get().lastError, session.state.get().pending.error)
  assert.ok(session.store.has('shape:later'))
  await assert.rejects(session.retry(), error => error.code === 'conflict')
  assert.equal(mine(host).length, 0)
  session.discardPending()
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
  assert.equal(session.state.get().lastError, null)
})

test('之前没保存的改动连同新手势被服务端拒收：两笔都留在画面上记为被拒，等宿主备份后放弃', async t => {
  const { host, session, down } = await open(t)
  down(true)
  await draw(session, shape('a'))
  down(false)
  host.beforeCommit(() => { throw Object.assign(new Error('服务端拒收'), { code: 'invalid-input' }) })
  assert.equal((await draw(session, shape('b'))).unsaved.code, 'invalid-input')
  assert.deepEqual(brief(session), { reason: 'rejected', records: 2 })
  assert.equal(session.state.get().lastError, session.state.get().pending.error)
  assert.ok(session.store.has('shape:a') && session.store.has('shape:b'))
  assert.throws(() => session.commitCommands([shape('x')]), error => error.code === 'pending')
  session.discardPending()
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
})

test('先存没保存的再执行命令：中间混进别人的改动时，命令按调用时的版本被拦下', async t => {
  const { host, session, down } = await open(t)
  down(true)
  await draw(session, shape('a'))
  down(false)
  const seen = session.state.get().revision
  await session.commitCommands([shape('b')], { expectedRevision: seen })
  assert.ok(host.current().snapshot.store['shape:a'] && host.current().snapshot.store['shape:b'])
  await draw(session, shape('c'))
  down(true)
  await draw(session, shape('d'))
  down(false)
  await host.remote([shape('other')], { broadcast: false })
  const before = mine(host).length, stale = session.state.get().revision
  await assert.rejects(session.commitCommands([shape('e')], { expectedRevision: stale }), error => error.code === 'conflict')
  assert.ok(host.current().snapshot.store['shape:d'])
  assert.equal(host.current().snapshot.store['shape:e'], undefined)
  assert.equal(mine(host).length, before + 1)
})

test('回执丢了又读不到，之后收到更新时认出已经存上，不当成冲突', async t => {
  const host = memoryHost(), commit = host.transport.commit, read = host.transport.read
  let lost = true
  host.transport.commit = async request => { await commit(request); if (lost) throw unreachable(); return null }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:unsaved-test' })
  t.after(() => session.dispose())
  host.transport.read = async () => { throw new Error('读不到') }
  assert.ok((await draw(session, shape('a'))).unsaved)
  host.transport.read = read
  lost = false
  await session.refresh()
  assert.equal(session.state.get().pending, null)
  assert.deepEqual(snapshotOf(session), host.current().snapshot)
  assert.equal(host.commits.length, 1)
})

test('存上了但读回的内容无效：画面回到最后确认的版本、不留没人管的改动，刷新后再显示', async t => {
  const host = memoryHost(), commit = host.transport.commit, read = host.transport.read
  host.transport.commit = async request => { await commit(request); throw unreachable() }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:unsaved-test' })
  t.after(() => session.dispose())
  host.transport.read = async () => ({ ...(await read()), revision: '' })
  await assert.rejects(draw(session, shape('a')), /没有回应/)
  assert.equal(session.state.get().pending, null)
  assert.equal(session.store.has('shape:a'), false)
  host.transport.read = read
  await session.refresh()
  assert.ok(session.store.has('shape:a'))
  assert.equal(host.commits.length, 1)
})

test('没保存的原因留在 pending 里，下一笔开始也不丢；读回时发现冲突就报冲突', async t => {
  const seed = executeCanvasCommands(createCanvasSnapshot(), [shape('shared')]).snapshot
  const { host, session, down } = await open(t, seed)
  down(true)
  await draw(session, update('shared', { x: 25 }))
  session.beginGesture()
  assert.equal(session.state.get().lastError, null)
  assert.deepEqual(session.state.get().pending.error, { code: 'unreachable', message: '本机服务没有回应' })
  session.cancelGesture()
  await host.remote([update('shared', { y: 99 })], { broadcast: false })
  assert.equal((await draw(session, shape('b'))).unsaved.code, 'conflict')
  assert.equal(session.state.get().pending.reason, 'conflict')
  assert.equal(session.state.get().lastError.code, 'conflict')
  assert.equal(session.state.get().lastError, session.state.get().pending.error)
})

test('卡在冲突的改动，别人改回去以后重试能存上', async t => {
  const seed = executeCanvasCommands(createCanvasSnapshot(), [shape('shared')]).snapshot
  const { host, session, down } = await open(t, seed)
  down(true)
  await draw(session, update('shared', { x: 25 }))
  const before = host.current().snapshot.store['shape:shared']
  await host.remote([update('shared', { y: 99 })])
  await session.whenIdle()
  await host.remote([{ type: 'put', record: before }])
  down(false)
  await session.retry()
  assert.equal(session.state.get().pending, null)
  assert.equal(host.current().snapshot.store['shape:shared'].x, 25)
})

test('等全部保存完：排队的提交都结束才返回，失败也算结束', async t => {
  const { host, session } = await open(t)
  let release
  host.beforeCommit(() => new Promise(resolve => { release = resolve }))
  const saving = draw(session, shape('a'))
  let idle = false
  const waiting = session.whenIdle().then(() => { idle = true })
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(idle, false)
  assert.equal(session.state.get().isSubmitting, true)
  release()
  await saving
  await waiting
  assert.equal(idle, true)
  assert.equal(session.state.get().isSubmitting, false)
  await session.whenIdle()
})
