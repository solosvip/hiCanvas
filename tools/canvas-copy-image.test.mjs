import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { createCanvasExport } from '../engine/index.js'

const complete = format => ({ status: 'complete', bytes: new TextEncoder().encode(format === 'svg' ? '<svg xmlns="http://www.w3.org/2000/svg"/>' : 'synthetic-png'), mime: format === 'svg' ? 'image/svg+xml' : 'image/png' })
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
async function fixture(options = {}) {
  let exporter
  const f = await creationFixture({ commands: [{ type: 'create_shape', id: 'shape:a', shapeType: 'geo' }, { type: 'create_shape', id: 'shape:offscreen', shapeType: 'geo', x: 3000 }],
    output: { run: value => exporter.run(value), availability: value => exporter.availability(value) }, ...options })
  const renders = [], downloads = [], copies = []
  exporter = createCanvasExport({ session: f.session, interaction: f.interaction, background: '#fff', render: async (snapshot, value) => { const result = complete(value.format); renders.push({ snapshot, value, result }); return result }, download: result => downloads.push(result), copy: result => copies.push(result) })
  return { ...f, exporter, renders, downloads, copies, close() { exporter.dispose(); f.close() } }
}

test('两个只读编辑动作分别路由SVG和PNG，复制不下载、不提交', async () => {
  const f = await fixture()
  try {
    const before = f.current(), state = f.interaction.state.get()
    for (const format of ['svg', 'png']) {
      const result = await f.interaction.runAction(`copy-as-${format}`)
      assert.equal(result.mime, format === 'svg' ? 'image/svg+xml' : 'image/png')
      assert.equal(f.copies.at(-1), result)
    }
    assert.equal(f.renders.length, 2); assert.equal(f.copies.length, 2); assert.equal(f.downloads.length, 0)
    assert.equal(f.commits.length, 0); assert.deepEqual(f.current(), before); assert.deepEqual(f.interaction.state.get(), state)
  } finally { f.close() }
})

test('无选择复制全页，右键锁定目标不误退全页，失效目标拒绝，空画板禁用', async () => {
  const f = await fixture()
  try {
    await f.interaction.runAction('copy-as-png'); assert.equal(f.renders.at(-1).value.ids, undefined)
    await f.remote([{ type: 'toggle_lock', ids: ['shape:a'] }])
    const locked = f.session.store.get('shape:a'), point = { x: locked.x + locked.props.w / 2, y: locked.y + locked.props.h / 2 }
    assert.deepEqual(f.interaction.state.get().selectedIds, [])
    const targetId = f.interaction.getImageCopyTarget(point)
    assert.equal(targetId, 'shape:a')
    assert.equal((await f.interaction.runAction('copy-as-svg', { targetId })).status, 'complete')
    assert.deepEqual(f.renders.at(-1).value.ids, ['shape:a']); assert.equal(f.copies.length, 2)
    assert.deepEqual(f.interaction.state.get().selectedIds, [])
    await f.remote([{ type: 'unlock_all' }, { type: 'delete', ids: ['shape:a'] }])
    assert.equal((await f.interaction.runAction('copy-as-svg', { targetId })).reason, 'output-target-unavailable'); assert.equal(f.renders.length, 2)
    await f.remote([{ type: 'delete', ids: ['shape:offscreen'] }])
    assert.equal(f.interaction.getActions().find(a => a.id === 'copy-as-png').available, false)
    assert.equal((await f.interaction.runAction('copy-as-png')).status, 'unavailable'); assert.equal(f.copies.length, 2)
  } finally { f.close() }
})

test('PNG菜单和真实标准化键盘输入共用动作，keyup/repeat/修饰错误不多写，SVG不新增快捷键', async () => {
  const f = await fixture()
  try {
    await f.key('C', { metaKey: true, shiftKey: true })
    await f.key('C', { metaKey: true, shiftKey: true, repeat: true })
    await f.key('C', { metaKey: true, shiftKey: true }, 'key_up')
    await f.key('C', { metaKey: true, altKey: true })
    assert.equal(f.copies.length, 1); assert.equal(f.copies[0].mime, 'image/png')
    for (const owner of ['button', 'toolbar-button', 'anchor', 'menu-trigger']) {
      f.interaction.setInputContext({ owner }); await f.key('C', { ctrlKey: true, shiftKey: true })
    }
    assert.equal(f.copies.length, 5)
    for (const context of [{ owner: 'form' }, { owner: 'select' }, { owner: 'menu' }, { owner: 'text-editing' }, { owner: 'menu-trigger', expanded: true }, { owner: 'canvas', isComposing: true }]) {
      f.interaction.setInputContext(context); await f.key('C', { metaKey: true, shiftKey: true })
    }
    f.interaction.setInputContext({ owner: 'canvas' }); await f.key('C', { metaKey: true, shiftKey: true, isComposing: true })
    assert.equal(f.copies.length, 5); assert.equal(f.commits.length, 0)
  } finally { f.close() }
})

test('图片动作不替代普通对象copy/paste端口或加入跨动作对象缓存', async () => {
  const calls = []; let copied
  const f = await fixture({ clipboard: { write: async value => { calls.push('write'); copied = value }, read: async () => { calls.push('read'); return copied } } })
  try {
    f.interaction.select('all')
    await f.interaction.runAction('copy')
    const ordinary = calls.length
    assert.ok(ordinary > 0)
    await f.interaction.runAction('copy-as-svg'); await f.interaction.runAction('copy-as-png')
    assert.equal(calls.length, ordinary); assert.equal(f.copies.length, 2)
    assert.equal((await f.interaction.runAction('copy')).status, 'copied')
    assert.equal(f.commits.length, 0)
    assert.equal((await f.interaction.runAction('paste')).status, 'applied')
    assert.deepEqual(calls, ['write', 'write', 'read'])
    assert.equal(f.commits.length, 1)
    assert.equal(f.shapes().length, 4)
  } finally { f.close() }
})

test('共享busy覆盖渲染和实际写入，等write完成才成功；不同控制器互不取消', async () => {
  const f = await creationFixture(), write = deferred(), entered = deferred()
  let downloads = 0, writes = 0
  const setup = { session: f.session, interaction: f.interaction, background: '#fff', render: async () => complete('png'), download: () => downloads++ }
  const a = createCanvasExport({ ...setup, copy: () => { writes++; entered.resolve(); return write.promise } }), b = createCanvasExport({ ...setup, copy: async () => {} })
  try {
    const pending = a.run({ destination: 'clipboard' }); await entered.promise
    assert.equal(a.state.get().busy, true); assert.equal((await a.run()).reason, 'exporting')
    assert.equal(a.availability({ destination: 'clipboard' }), 'exporting'); assert.equal(writes, 1); assert.equal(downloads, 0)
    await b.run(); assert.equal(downloads, 1)
    write.resolve(); assert.equal((await pending).status, 'complete'); assert.equal(a.state.get().busy, false)
  } finally { a.dispose(); b.dispose(); f.close() }
})

test('写入前取消0调用；写入开始后取消立即返回结果未知，迟到结果不提示成功', async () => {
  const f = await creationFixture(), render = deferred(), write = deferred(), entered = deferred()
  let writing = false, writes = 0
  const a = createCanvasExport({ session: f.session, interaction: f.interaction, background: '#fff', render: () => writing ? Promise.resolve(complete('png')) : render.promise, download: () => assert.fail('copy downloaded'), copy: () => { writes++; entered.resolve(); return write.promise } })
  try {
    const first = a.run({ destination: 'clipboard' }); a.cancel(); render.resolve(complete('png'))
    assert.equal((await first).status, 'cancelled'); assert.equal(writes, 0)
    writing = true
    const next = a.run({ destination: 'clipboard' }); await entered.promise; a.cancel()
    const result = await next
    assert.equal(result.status, 'unknown'); assert.match(result.message, /未知/); assert.equal(a.state.get().busy, false)
    write.resolve(); await Promise.resolve(); assert.equal(result.status, 'unknown'); assert.equal(writes, 1)
  } finally { a.dispose(); f.close() }
})

test('写入错误不重试，忙状态释放且可重新尝试；缺能力不先渲染', async () => {
  const f = await creationFixture(); let renders = 0, writes = 0, fail = true
  const setup = { session: f.session, interaction: f.interaction, background: '#fff', render: async () => { renders++; return complete('png') }, download: () => assert.fail('copy downloaded') }
  const a = createCanvasExport({ ...setup, copy: () => { writes++; if (fail) throw new DOMException('Denied', 'NotAllowedError') } }), missing = createCanvasExport(setup)
  try {
    assert.equal((await missing.run({ destination: 'clipboard' })).reason, 'clipboard-unavailable'); assert.equal(renders, 0)
    await assert.rejects(a.run({ destination: 'clipboard' }), /Denied/); assert.equal(writes, 1); assert.equal(a.state.get().busy, false)
    fail = false; assert.equal((await a.run({ destination: 'clipboard' })).status, 'complete'); assert.equal(writes, 2)
  } finally { a.dispose(); missing.dispose(); f.close() }
})

test('写入超时返回未知，拒绝非法时限，不留下busy或重试', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const f = await creationFixture(), entered = deferred(), late = deferred(); let writes = 0, successful = 0, writeSignal
  const a = createCanvasExport({ session: f.session, interaction: f.interaction, background: '#fff', render: async () => complete('png'), download: () => assert.fail(), copy: async (_result, { signal }) => { writes++; writeSignal = signal; entered.resolve(); await late.promise; signal.throwIfAborted(); successful++ } })
  try {
    const pending = a.run({ destination: 'clipboard', timeout: 20 }); await entered.promise; t.mock.timers.tick(20)
    assert.equal((await pending).status, 'unknown'); assert.equal(writes, 1); assert.equal(a.state.get().busy, false)
    assert.equal(writeSignal.aborted, true); late.resolve(); await Promise.resolve(); await Promise.resolve(); assert.equal(successful, 0)
    for (const timeout of [0, -1, Infinity, 2 ** 31]) await assert.rejects(a.run({ destination: 'clipboard', timeout }), /时限/)
  } finally { a.dispose(); f.close() }
})
