import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { creationFixture } from './creation-test-fixture.mjs'

const commands = [{ type: 'create_shape', id: 'shape:source', shapeType: 'geo', x: 20, y: 30 }]
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
async function setup(t, { renderGate, uploadGate, ...options } = {}) {
  let uploads = 0, cleanups = 0, renders = 0
  const reached = deferred(), rendered = deferred()
  const bounds = { x: 19, y: 29, w: 202, h: 122 }
  const image = { src: '/c/11111111-1111-4111-8111-111111111111/assets/synthetic-media-import-flat.png', w: 404, h: 244, mimeType: 'image/png', isAnimated: false }
  const port = { format: 'png',
    preflight: () => ({ status: 'ready', bounds, width: 404, height: 244, scale: 2 }),
    render: async () => { renders++; rendered.resolve(); await renderGate?.promise; return { status: 'complete', bounds, width: 404, height: 244, scale: 2, mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) } },
    begin: () => ({ upload: async () => { uploads++; reached.resolve(); await uploadGate?.promise; return { ...image } }, abort: async () => { cleanups++; return { remaining: 0 } } }),
    ...options.port,
  }
  const f = await creationFixture({ commands, ...options, flatten: port })
  f.interaction.select('all')
  t.after(() => f.close())
  return { ...f, image, reached: reached.promise, rendered: rendered.promise, uploads: () => uploads, cleanups: () => cleanups, renders: () => renders }
}

test('Shift+F复用公开动作：一次上传、一次提交，选择新图片且可撤销', async t => {
  const f = await setup(t)
  assert.equal(f.interaction.getFlatten().status, 'ready')
  await f.key('F', { shiftKey: true })
  assert.equal(f.commits.length, 1); assert.equal(f.uploads(), 1)
  assert.equal(f.commits[0].commands[0].type, 'flatten_shapes')
  assert.equal(f.shapes().length, 1); assert.equal(f.shapes()[0].type, 'image')
  assert.deepEqual(f.interaction.state.get().selectedIds, [f.shapes()[0].id])
  await f.session.undo(); assert.deepEqual(f.current().store, f.initial.store)
})

for (const cancel of ['escape', 'selection', 'tool', 'signal', 'timeout', 'dispose']) test(`上传等待中${cancel}取消，双触发不重复上传，源项和历史不变`, async t => {
  const timed = new AbortController(), originalTimeout = AbortSignal.timeout.bind(AbortSignal)
  if (cancel === 'timeout') t.mock.method(AbortSignal, 'timeout', ms => ms === 60000 ? timed.signal : originalTimeout(ms))
  const gate = deferred(), f = await setup(t, { uploadGate: gate }), controller = new AbortController()
  const before = structuredClone(f.current()), pending = f.interaction.flatten({ type: 'start', signal: controller.signal })
  await f.reached
  assert.equal((await f.interaction.flatten({ type: 'start' })).status, 'unavailable')
  if (cancel === 'escape') f.key('Escape')
  if (cancel === 'selection') f.interaction.select('clear')
  if (cancel === 'tool') f.interaction.setTool('hand')
  if (cancel === 'signal') controller.abort()
  if (cancel === 'timeout') timed.abort()
  if (cancel === 'dispose') f.interaction.dispose()
  gate.resolve()
  assert.equal((await pending).status, 'cancelled')
  assert.equal(f.commits.length, 0); assert.equal(f.uploads(), 1); assert.equal(f.cleanups(), 1)
  assert.deepEqual(f.current(), before)
})

test('准备期间目标被锁、被改或新增绑定整次拒绝，坏回执也不提交', async t => {
  for (const mode of ['lock', 'move', 'binding', 'bad-receipt']) {
    const gate = deferred(), f = await setup(t, { uploadGate: gate, ...(mode === 'bad-receipt' ? { port: { begin: () => ({ upload: async () => ({ src: 'https://external.invalid/a.png' }), abort: async () => ({ remaining: 0 }) }) } } : {}) })
    const pending = f.interaction.flatten({ type: 'start' })
    if (mode === 'bad-receipt') { await assert.rejects(pending, /回执/); continue }
    await f.reached
    await f.remote({
      lock: [{ type: 'toggle_lock', ids: ['shape:source'] }], move: [{ type: 'update', id: 'shape:source', changes: { x: 25 } }],
      binding: [{ type: 'create_shape', id: 'shape:arrow', shapeType: 'arrow', x: 600 }, { type: 'put', record: { id: 'binding:late', typeName: 'binding', type: 'arrow', fromId: 'shape:arrow', toId: 'shape:source', props: { terminal: 'end', normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: true, snap: 'none' }, meta: {} } }],
    }[mode])
    gate.resolve(); await assert.rejects(pending, /变化|锁定/)
    assert.equal(f.commits.length, 0); assert.ok(f.current().store['shape:source'])
  }
})

for (const refresh of [true, false]) test(`#245：准备期间无关改动（${refresh ? '已' : '未'}收到刷新）照样成功，一次撤销只退扁平化`, async t => {
  const gate = deferred(), f = await setup(t, { uploadGate: gate }), pending = f.interaction.flatten({ type: 'start' })
  await f.reached
  await f.remote([{ type: 'create_shape', id: 'shape:remote', shapeType: 'geo', x: 3000 }], refresh)
  const before = structuredClone(f.current().store)
  gate.resolve(); assert.equal((await pending).status, 'complete')
  assert.equal(f.commits.length, 1); assert.ok(f.current().store['shape:remote']); assert.equal(f.current().store['shape:source'], undefined)
  await f.session.undo(); assert.deepEqual(f.current().store, before)
})

test('#245：准备期间自己改选区仍算取消，不因为无关的远端改动变成冲突', async t => {
  const gate = deferred(), f = await setup(t, { uploadGate: gate }), pending = f.interaction.flatten({ type: 'start' })
  await f.reached
  await f.remote([{ type: 'create_shape', id: 'shape:remote', shapeType: 'geo', x: 3000 }])
  f.interaction.select('clear'); gate.resolve()
  assert.equal((await pending).status, 'cancelled'); assert.equal(f.commits.length, 0); assert.equal(f.cleanups(), 1)
})

test('#245：选区大到装不下记录条件时，退回比较整板版本，不是不能扁平化', async t => {
  // 20000 conditions is the shared limit; every selected shape needs four.
  const seed = executeCanvasCommands(createCanvasSnapshot(), commands).snapshot.store['shape:source']
  const key = n => 'a' + String(n).split('').map(digit => 'BCDEFGHIJK'[digit]).join('').padStart(4, 'B')
  const many = Array.from({ length: 5200 }, (_, n) => ({ type: 'put', record: { ...structuredClone(seed), id: `shape:n${n}`, index: key(n), x: n % 70 * 20, y: (n / 70 | 0) * 20 } }))
  const guards = [], abort = async () => ({ remaining: 0 }), gates = [deferred(), deferred()]
  let uploads = 0
  const f = await setup(t, { commands: many, port: { begin: ({ guard }) => { guards.push(guard); return { upload: async () => { const n = uploads++; gates[n].entered?.(); await gates[n].promise; return { src: '/c/11111111-1111-4111-8111-111111111111/assets/synthetic-media-import-flat.png', w: 404, h: 244, mimeType: 'image/png', isAnimated: false } }, abort } } } })
  const reached = n => new Promise(resolve => { gates[n].entered = resolve })
  const first = reached(0), refused = f.interaction.flatten({ type: 'start' })
  await first; await f.remote([{ type: 'create_shape', id: 'shape:remote', shapeType: 'geo', x: 9000 }])
  gates[0].resolve(); await assert.rejects(refused, /变化/); assert.equal(f.commits.length, 0)
  const second = reached(1), accepted = f.interaction.flatten({ type: 'start' })
  await second; gates[1].resolve()
  assert.equal((await accepted).status, 'complete'); assert.equal(f.commits[0].recordBasis, undefined); assert.deepEqual(guards, [undefined, undefined])
})

for (const late of ['signal', 'timeout', 'dispose']) test(`提交发出后迟到${late}不能声称回滚，也不重发`, async t => {
  const timed = new AbortController(), originalTimeout = AbortSignal.timeout.bind(AbortSignal)
  if (late === 'timeout') t.mock.method(AbortSignal, 'timeout', ms => ms === 60000 ? timed.signal : originalTimeout(ms))
  const entered = deferred(), gate = deferred(), f = await setup(t, { beforeCommit: async () => { entered.resolve(); await gate.promise } })
  const controller = new AbortController(), pending = f.interaction.flatten({ type: 'start', signal: controller.signal })
  await entered.promise
  if (late === 'signal') controller.abort()
  if (late === 'timeout') timed.abort()
  assert.equal(f.interaction.flatten({ type: 'cancel' }), false)
  if (late === 'dispose') f.interaction.dispose(); else f.interaction.setTool('hand')
  gate.resolve()
  assert.equal((await pending).status, 'complete'); assert.equal(f.commits.length, 1)
  assert.equal(f.shapes()[0].type, 'image')
})

test('输入框、重复按键和其他修饰键不触发扁平化，孤立图片不操作', async t => {
  const f = await setup(t)
  f.interaction.setInputContext({ owner: 'form' })
  await f.key('F', { shiftKey: true }); assert.equal(f.renders(), 0)
  assert.equal((await f.interaction.flatten({ type: 'start' })).status, 'unavailable')
  f.interaction.setInputContext({ owner: 'canvas' })
  await f.key('F', { shiftKey: true, repeat: true }); await f.key('F', { shiftKey: true, altKey: true })
  assert.equal(f.renders(), 0)
  await f.interaction.flatten({ type: 'start' })
  assert.equal(f.interaction.getFlatten().reason, 'already-image')
})

test('清理失败提示不被原上传错误覆盖，原错误仍可读且忙状态释放；两句接成一句，没有「。；」（#416）', async t => {
  const upload = async () => { throw new Error('合成原上传错误。') }
  const f = await setup(t, { port: { begin: () => ({ upload, abort: async () => { throw new Error('合成清理失败') } }) } })
  const said = '合成原上传错误；本次临时文件未完全清理，请稍后重试。'
  await assert.rejects(f.interaction.flatten({ type: 'start' }), error => error.message === said)
  assert.equal(f.interaction.state.get().lastError.message, said)
  assert.equal(f.interaction.state.get().flattenStatus.phase, 'idle')
  assert.equal(f.interaction.getFlatten().status, 'ready')
  assert.equal(f.commits.length, 0)
})

// #236: three shapes far apart flatten into three images through one attempt.
async function multi(t, { failAt, failStage = 'upload', renderGate } = {}) {
  const begins = [], uploads = [], renders = [], aborts = []
  const box = n => ({ x: n * 1000 - 1, y: 29, w: 202, h: 122 })
  const image = n => ({ src: `/c/11111111-1111-4111-8111-111111111111/assets/synthetic-media-import-part${n}.png`, w: 404, h: 244, mimeType: 'image/png', isAnimated: false })
  const part = options => Number(options.ids[0].slice(10))
  const port = { format: 'png',
    preflight: (_snapshot, options) => ({ status: 'ready', bounds: box(part(options)), width: 404, height: 244, scale: 2 }),
    render: async (snapshot, options) => {
      const n = renders.push(options.ids) - 1
      await renderGate?.(n)
      if (failStage === 'render' && n === failAt) throw new Error('合成第二张渲染失败')
      return { status: 'complete', bounds: box(part(options)), width: 404, height: 244, scale: 2, mime: 'image/png', bytes: new Uint8Array([1]) }
    },
    begin: options => {
      begins.push(options.fileCount)
      return { upload: async result => { const n = uploads.push(result) - 1; if (failStage === 'upload' && n === failAt) throw new Error('合成上传失败'); if (failStage === 'receipt' && n === failAt) return { src: 'https://external.invalid/a.png' }; return image(result.bounds.x === -1 ? 0 : (result.bounds.x + 1) / 1000) }, abort: async () => { aborts.push(true); return { remaining: 0 } } }
    },
  }
  const f = await creationFixture({ commands: [0, 1, 2].map(n => ({ type: 'create_shape', id: `shape:part${n}`, shapeType: 'geo', x: n * 1000 })), flatten: port })
  f.interaction.select('all'); t.after(() => f.close())
  return { ...f, begins, uploads, renders, aborts }
}
test('#236三张图：一次开始上传（数量3）、逐张渲染上传、全部收齐后一次提交，选中全部新图，一步撤销', async t => {
  const f = await multi(t), result = await f.interaction.flatten({ type: 'start' })
  assert.equal(result.status, 'complete'); assert.equal(result.shapeIds.length, 3); assert.equal(result.assetIds.length, 3)
  assert.deepEqual(f.begins, [3]); assert.equal(f.uploads.length, 3); assert.deepEqual(f.renders, [['shape:part0'], ['shape:part1'], ['shape:part2']])
  assert.equal(f.commits.length, 1); assert.equal(f.commits[0].commands.length, 1); assert.equal(f.commits[0].commands[0].parts.length, 3)
  assert.deepEqual(f.aborts, [])
  assert.deepEqual(f.shapes().map(shape => shape.type), ['image', 'image', 'image'])
  assert.deepEqual(f.interaction.state.get().selectedIds, result.shapeIds)
  await f.session.undo(); assert.deepEqual(f.current().store, f.initial.store)
})
for (const [failStage, failAt] of [['render', 1], ['upload', 2], ['receipt', 1]]) test(`#236第${failAt + 1}张${failStage}失败：零提交、只清理一次、画板不变`, async t => {
  const f = await multi(t, { failStage, failAt }), before = structuredClone(f.current())
  await assert.rejects(f.interaction.flatten({ type: 'start' }), /失败|回执/)
  assert.equal(f.commits.length, 0); assert.deepEqual(f.aborts, [true]); assert.deepEqual(f.begins, [3])
  assert.deepEqual(f.current(), before); assert.equal(f.interaction.getFlatten().status, 'ready')
})
test('#236渲染第二张期间远端改动目标：整次拒绝，不上传后续、不提交', async t => {
  let gate
  const f = await multi(t, { renderGate: async n => { if (n === 1) await gate } })
  let release; gate = new Promise(resolve => { release = resolve })
  const pending = f.interaction.flatten({ type: 'start' })
  while (f.renders.length < 2) await new Promise(resolve => setTimeout(resolve, 1))
  await f.remote([{ type: 'update', id: 'shape:part2', changes: { x: 2500 } }])
  release(); await assert.rejects(pending, /变化/)
  assert.equal(f.commits.length, 0); assert.equal(f.uploads.length, 1); assert.deepEqual(f.aborts, [true])
})
