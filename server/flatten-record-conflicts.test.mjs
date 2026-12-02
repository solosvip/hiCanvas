import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { getIndexBetween } from '@tldraw/utils'
import { fixture } from './test-helpers.mjs'
import { captureRecordBasis, createEditorSession, executeCanvasCommands, getRecordDependencies } from '../engine/index.js'
import { flattenPlan } from '../engine/flatten-plan.js'
import { createFlatten } from '../engine/interaction/flatten.js'
import { createFlattenUpload } from '../tools/renderer-preview/flatten-upload.js'
import { rasterFiles } from '../tools/renderer-preview/image-fixtures.js'

// #245: flattening prepares images, then saves. Edits to anything it neither
// draws nor changes may land in between; edits to its targets refuse it whole.
const geo = (id, x, y, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 160, h: 100 }, ...extra })
const make = (id, shapeType, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, ...extra })
const inside = parent => ({ parentId: `shape:${parent}` })
const move = (id, x) => [{ type: 'update', id: `shape:${id}`, changes: { x } }]
const bind = (id, from, to, terminal = 'end') => ({ type: 'put', record: { id: `binding:${id}`, typeName: 'binding', type: 'arrow', fromId: `shape:${from}`, toId: `shape:${to}`, props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: true, snap: 'none' }, meta: {} } })
const bounds = { x: 20, y: 30, w: 160, h: 90 }

async function setup(t, commands, ids, stage) {
  const f = await fixture(t), { id } = await f.workspace.open({ title: '合成扁平化记录条件' }), actor = 'ui:flatten-245', query = `?conversation=${id}`
  const submit = async (operations, who = 'remote:245') => { const { revision } = await f.workspace.read(id); return f.workspace.submitCommands(id, revision, who, () => operations) }
  await submit(commands, 'fixture')
  let remote, commits = 0, uploads = 0
  const hit = async name => { if (name === stage) { const run = remote; remote = undefined; await run?.() } }
  const call = async (path, method, body) => {
    const reply = await f.api(path + query, method, body, { 'x-hicanvas-actor': actor })
    if (reply.status !== 200) throw Object.assign(new Error(reply.body.error), { code: reply.status === 409 ? 'conflict' : 'transport' })
    return reply.body
  }
  const session = await createEditorSession({ actor, transport: {
    read: () => call('/api/canvas'), subscribe: () => () => {},
    async commit(request) {
      commits++; await hit('commit')
      return call('/api/canvas/operations', 'POST', { expectedRevision: request.expectedRevision, operations: request.commands, recordBasis: request.recordBasis })
    },
    undo: request => call('/api/canvas/undo', 'POST', { expectedRevision: request.expectedRevision }),
    redo: request => call('/api/canvas/redo', 'POST', { expectedRevision: request.expectedRevision }),
  } })
  const originalFetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const body = options?.body && JSON.parse(options.body)
    // begin: the token is not granted yet; upload: the file is not written yet;
    // uploaded: the file exists and the save has not been sent.
    if (body?.purpose === 'file-import-begin') await hit('begin')
    if (body?.purpose === 'file-import') { uploads++; await hit('upload') }
    const response = await originalFetch(typeof input === 'string' && input.startsWith('/') ? f.base + input : input, options)
    if (body?.purpose === 'file-import') await hit('uploaded')
    return response
  })
  const host = createFlattenUpload({ metadata: { persistent: true, conversationId: id, actor }, document: {}, host: {}, format: 'png' })
  // Scenes select exact nested shapes, which gestures cannot reach directly, so
  // the action runs with a fixed selection; gestures have their own tests.
  const state = { toolId: 'select', mode: 'idle', selectedIds: ids.map(name => `shape:${name}`), inputContext: { owner: 'canvas', isComposing: false } }
  const action = createFlatten({ session, read: () => state, change() {}, report() {} }, {
    ...host, preflight: () => ({ status: 'ready', bounds, width: 320, height: 180, scale: 2 }),
    render: async () => ({ status: 'complete', bounds, width: 320, height: 180, scale: 2, mime: 'image/png', bytes: new Uint8Array(Buffer.from(rasterFiles.png.base64, 'base64')) }),
  })
  const interaction = { flatten: options => action.action(options) }
  f.beforeClose(() => { action.dispose(); session.dispose() })
  return { ...f, id, session, interaction, submit, read: () => f.workspace.read(id), files: async () => readdir(await f.workspace.assetsDir(id)).catch(error => { if (error.code === 'ENOENT') return []; throw error }), commits: () => commits, uploads: () => uploads, onHit: fn => { remote = fn } }
}

const scenes = {
  root: { commands: [geo('a', 0, 0), geo('b', 100, 60), geo('far', 4000, 0), geo('mate', 4000, 400)], ids: ['a', 'b'] },
  frame: { commands: [make('frame', 'frame', { x: 100, y: 100, props: { w: 600, h: 400 } }), geo('a', 20, 20, inside('frame')), geo('b', 90, 60, inside('frame')), geo('mate', 300, 20, inside('frame')), geo('far', 4000, 0)], ids: ['a', 'b'] },
  wholeFrame: { commands: [make('frame', 'frame', { x: 100, y: 100, props: { w: 600, h: 400 } }), geo('in', 20, 20, inside('frame')), geo('far', 4000, 0)], ids: ['frame'] },
  group: { commands: [make('group', 'group'), geo('a', 0, 0, inside('group')), geo('b', 90, 60, inside('group')), geo('mate', 300, 0, inside('group')), geo('far', 4000, 0)], ids: ['a', 'b'] },
  lastInGroup: { commands: [make('outer', 'group'), geo('peer', 900, 0, inside('outer')), make('group', 'group', inside('outer')), geo('a', 0, 0, inside('group')), geo('b', 90, 60, inside('group')), geo('far', 4000, 0)], ids: ['a', 'b'] },
  external: { commands: [geo('a', 0, 0), make('arrow', 'arrow', { x: 400, y: 50 }), bind('out', 'arrow', 'a'), geo('far', 4000, 0)], ids: ['a'] },
  arrow: { commands: [geo('target', 600, 0), make('arrow', 'arrow', { x: 0, y: 50 }), bind('in', 'arrow', 'target'), geo('far', 4000, 0)], ids: ['arrow'] },
  deck: { commands: [make('deck', 'frame', { meta: { cowartAiSlides: true } }), make('p1', 'image', { ...inside('deck'), props: { w: 240, h: 140 } }), make('far', 'geo', { x: 4000 })], ids: ['deck'] },
}
const unrelated = [
  ['root', '移动远处对象', move('far', 5000)], ['root', '新建对象在最上层', [geo('new', 2000, 0)]], ['root', '删除远处对象', [{ type: 'delete', ids: ['shape:far'] }]],
  ['root', '远处对象新增绑定', [make('line', 'arrow', { x: 3000 }), bind('far', 'line', 'far')]],
  ['frame', '同框未选兄弟被改', move('mate', 360)], ['frame', '同框新增兄弟', [geo('new', 400, 200, inside('frame'))]],
  ['group', '同组未选兄弟被改且组不解散', [{ type: 'update', id: 'shape:mate', changes: { props: { color: 'red' } } }]],
  ['lastInGroup', '外层不解散时外层同级不受限', move('far', 5000)], ['wholeFrame', '框外对象被改', move('far', 5000)],
  ['external', '远处对象被改', move('far', 5000)], ['arrow', '远处对象被改', move('far', 5000)], ['deck', '幻灯片外对象被改', move('far', 5000)],
]
const related = [
  ['root', '源项移动', move('a', 10)], ['root', '源项被锁', [{ type: 'toggle_lock', ids: ['shape:b'] }]], ['root', '源项被删', [{ type: 'delete', ids: ['shape:b'] }]], ['root', '源项新增绑定', [make('line', 'arrow', { x: 3000 }), bind('late', 'line', 'b')]],
  ['frame', '父框移动', move('frame', 200)], ['frame', '父框被锁', [{ type: 'toggle_lock', ids: ['shape:frame'] }]],
  ['wholeFrame', '选中框内的孩子被改', move('in', 40)], ['wholeFrame', '选中框内新增孩子', [geo('new', 60, 60, inside('frame'))]],
  ['group', '父组移动', move('group', 30)],
  ['lastInGroup', '要解散的组新增成员', [geo('new', 30, 30, inside('group'))]], ['lastInGroup', '要解散的组被绑定', [make('line', 'arrow', { x: 3000 }), bind('late', 'line', 'group')]],
  ['external', '绑定到源项的箭头移动', move('arrow', 500)], ['external', '绑定锚点变化', [{ type: 'update', id: 'binding:out', changes: { props: { normalizedAnchor: { x: .2, y: .8 } } } }]],
  ['arrow', '选中箭头的绑定目标移动', move('target', 700)], ['arrow', '选中箭头新增绑定', [bind('start', 'arrow', 'far', 'start')]],
  ['deck', '幻灯片内页被改', [{ type: 'update', id: 'shape:p1', changes: { props: { h: 200 } } }]],
]
// What the saved board must look like after a refusal: exactly the remote edit.
for (const [scene, name, operations] of unrelated) for (const stage of ['begin', 'upload', 'uploaded', 'commit']) test(`真实HTTP无关改动放行：${scene} ${name}（${stage}）`, async t => {
  const f = await setup(t, scenes[scene].commands, scenes[scene].ids, stage)
  let changed
  f.onHit(async () => { changed = await f.submit(operations) })
  const result = await f.interaction.flatten({ type: 'start' })
  assert.equal(result.status, 'complete'); assert.ok(changed, '前置：远端改动确实发生'); assert.equal(f.commits(), 1)
  const { snapshot } = await f.read()
  for (const id of result.shapeIds) assert.equal(snapshot.store[id].type, 'image')
  for (const id of scenes[scene].ids) assert.equal(snapshot.store[`shape:${id}`], undefined)
  await f.session.undo()
  assert.deepEqual((await f.read()).snapshot.store, changed.snapshot.store, '一次撤销恰好回到远端改动后的画板')
})
for (const [scene, name, operations] of related) for (const stage of ['begin', 'upload', 'uploaded', 'commit']) test(`真实HTTP相关改动拒绝：${scene} ${name}（${stage}）`, async t => {
  const f = await setup(t, scenes[scene].commands, scenes[scene].ids, stage)
  let after
  f.onHit(async () => { await f.submit(operations); after = await f.read(); if (stage === 'uploaded') await f.session.refresh() })
  await assert.rejects(f.interaction.flatten({ type: 'start' }), /变化|未重发|已锁定|仍然存在/)
  assert.ok(after, '前置：远端改动确实发生'); assert.deepEqual(await f.read(), after)
  assert.equal(f.commits(), stage === 'commit' ? 1 : 0, stage === 'commit' ? '发出后只一次、不重发' : '发出前已经拒绝')
  assert.deepEqual(await f.files(), [], '本次文件全部清掉')
})

for (const stage of ['upload', 'commit']) test(`真实HTTP：后插进两个源项之间的未选兄弟整次拒绝（${stage}）`, async t => {
  const f = await setup(t, scenes.root.commands, scenes.root.ids, stage), { snapshot } = await f.read()
  const index = getIndexBetween(snapshot.store['shape:a'].index, snapshot.store['shape:b'].index)
  let after
  f.onHit(async () => { await f.submit([geo('new', 50, 30), { type: 'update', id: 'shape:new', changes: { index } }]); after = await f.read() })
  await assert.rejects(f.interaction.flatten({ type: 'start' }), /夹有未选对象|未重发/)
  assert.deepEqual(await f.read(), after); assert.deepEqual(await f.files(), []); assert.equal(f.commits(), stage === 'commit' ? 1 : 0)
})

test('真实HTTP：上传凭证只接受扁平化的完整意图，缺条件、坏意图、多余字段都不发凭证', async t => {
  const f = await setup(t, scenes.root.commands, scenes.root.ids), { snapshot, revision } = await f.read()
  const intent = { type: 'flatten_target', ids: ['shape:a', 'shape:b'] }, recordBasis = captureRecordBasis(snapshot, getRecordDependencies(snapshot, [intent]))
  const begin = body => f.api(`/api/canvas/reference?conversation=${f.id}`, 'POST', { purpose: 'file-import-begin', fileCount: 1, ...body }, { 'x-hicanvas-actor': 'ui:flatten-245' })
  const good = await begin({ expectedRevision: revision, recordBasis, intent }); assert.equal(good.status, 200, JSON.stringify(good.body))
  for (const bad of [{ ids: [] }, { ids: ['shape:a', 3] }, { ids: 'shape:a' }, { pageId: 'page:page' }]) assert.equal((await begin({ expectedRevision: revision, recordBasis, intent: { ...intent, ...bad } })).status, 400, JSON.stringify(bad))
  assert.equal((await begin({ recordBasis, intent })).status, 428)
  assert.equal((await begin({ expectedRevision: revision, intent })).status, 400)
  for (const kind of ['children', 'bindings-from', 'bindings-to']) assert.equal((await begin({ expectedRevision: revision, recordBasis: { ...recordBasis, memberships: recordBasis.memberships.filter(query => query.kind !== kind) }, intent })).status, 400, `伪造缺少 ${kind}`)
})

const image = { src: '/c/11111111-1111-4111-8111-111111111111/assets/synthetic-media-import-flat.png', w: 320, h: 180, mimeType: 'image/png', isAnimated: false }
for (const [name, tree] of Object.entries({
  '嵌套组': [['outer', null, 'group'], ['mate', 'outer'], ['inner', 'outer', 'group'], ['a', 'inner'], ['b', 'inner'], ['deep', 'inner', 'group'], ['c', 'deep'], ['d', 'deep']],
  '两个内组': [['outer', null, 'group'], ['in1', 'outer', 'group'], ['a', 'in1'], ['b', 'in1'], ['in2', 'outer', 'group'], ['c', 'in2'], ['d', 'in2']],
  '框里的组': [['frame', null, 'frame'], ['outer', 'frame', 'group'], ['a', 'outer'], ['b', 'outer'], ['mate', 'frame']],
})) for (const gap of [40, 400]) test(`扁平化的依赖覆盖执行器的全部实际改动：${name}，间距 ${gap}，所有叶子子集`, async t => {
  const commands = [geo('far', 9000, 0), ...tree.map(([id, parent, type = 'geo'], n) => make(id, type, { ...parent && inside(parent), x: type === 'geo' ? n * (160 + gap) : 0, ...type === 'geo' && { props: { w: 160, h: 100 } }, ...type === 'frame' && { props: { w: 5000, h: 900 } } }))]
  const f = await setup(t, commands, []), { snapshot } = await f.read(), leaves = tree.filter(row => !row[2]).map(([id]) => `shape:${id}`)
  let ready = 0, dissolved = 0
  for (let mask = 1; mask < 1 << leaves.length; mask++) {
    const ids = leaves.filter((_, n) => mask & 1 << n)
    let plan
    try { plan = flattenPlan(snapshot, ids) } catch (error) { assert.match(error.message, /夹有未选/); continue }
    const command = { type: 'flatten_shapes', ids, parts: plan.parts.map((part, n) => ({ ids: part.ids, bounds, image, id: `shape:flat${n}`, assetId: `asset:flat${n}` })) }
    const dependencies = new Set(getRecordDependencies(snapshot, [command]).ids), target = getRecordDependencies(snapshot, [{ type: 'flatten_target', ids }])
    assert.deepEqual(target.ids, [...dependencies], '上传前的意图和提交的命令收集同一批记录')
    const { changes } = executeCanvasCommands(snapshot, [command]); ready++
    const missed = [...Object.keys(changes.updated), ...Object.keys(changes.removed)].filter(id => !dependencies.has(id))
    assert.deepEqual(missed, [], `扁平化 ${ids} 漏收`)
    if (Object.keys(changes.removed).some(id => snapshot.store[id].type === 'group')) dissolved++
    if (!tree.some(([id]) => id === 'frame')) assert.equal(dependencies.has('shape:far'), Object.hasOwn(changes.removed, 'shape:outer'), `扁平化 ${ids} 的外部同级判断错误`)
  }
  // Close leaves share one image and empty their group; far ones each keep an
  // image in it, so no group may dissolve.
  assert.ok(ready > 4 && (gap === 40 ? dissolved > 0 : dissolved === 0), `前置：可扁平化子集 ${ready}，其中解散 ${dissolved}`)
})
