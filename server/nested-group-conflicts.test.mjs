import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { captureRecordBasis, executeCanvasCommands, getRecordDependencies } from '../engine/index.js'
import { fixture } from './test-helpers.mjs'

// #247: deleting inside nested groups must predict the same automatic
// ungrouping the executor performs, counting children promoted from below.
const shape = (id, shapeType, parentId, x = 0) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, ...(parentId && { parentId: `shape:${parentId}` }), x })
const bind = (id, fromId, toId) => ({ type: 'put', record: { id: `binding:${id}`, typeName: 'binding', type: 'arrow', fromId, toId, props: { terminal: 'end', normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: true, snap: 'none' }, meta: {} } })
const basisFor = (snapshot, commands) => captureRecordBasis(snapshot, getRecordDependencies(snapshot, commands))
const trees = {
  // leaves and groups are listed in creation (layer) order on purpose: an
  // outer sibling below and above the inner groups exercises both visit orders.
  '三层，同级在下': [['outer', null, 'group'], ['mate', 'outer'], ['inner', 'outer', 'group'], ['a', 'inner'], ['b', 'inner'], ['deep', 'inner', 'group'], ['c', 'deep'], ['d', 'deep']],
  '三层，同级在上': [['outer', null, 'group'], ['inner', 'outer', 'group'], ['deep', 'inner', 'group'], ['c', 'deep'], ['d', 'deep'], ['a', 'inner'], ['mate', 'outer'], ['mate2', 'outer']],
  '外组成员最先被检查': [['outer', null, 'group'], ['a', 'outer'], ['mate', 'outer'], ['inner', 'outer', 'group'], ['x', 'inner'], ['y', 'inner']],
  '两个内组': [['outer', null, 'group'], ['in1', 'outer', 'group'], ['a', 'in1'], ['b', 'in1'], ['in2', 'outer', 'group'], ['c', 'in2'], ['d', 'in2']],
}

async function setup(t, tree) {
  const f = await fixture(t), { id } = await f.workspace.open({ title: '合成嵌套组' }), query = `?conversation=${id}`
  const read = async () => (await f.api('/api/canvas' + query)).body
  const post = (path, body) => f.api(path + query, 'POST', body, { 'x-hicanvas-actor': 'ui:nested' })
  const remote = async operations => {
    const response = await f.api('/api/canvas/operations' + query, 'POST', { expectedRevision: (await read()).revision, operations }, { 'x-hicanvas-actor': 'remote:247' })
    assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body
  }
  await remote([shape('far', 'geo', null, 4000), ...tree.map(([name, parent, type = 'geo'], i) => shape(name, type, parent, i * 200))])
  // Generated layer keys are jittered; pin them so the visit order the cases
  // are named after (roots sort by index, then id) is the same on every run.
  await remote(tree.map(([name], i) => ({ type: 'update', id: `shape:${name}`, changes: { index: `a${i + 1}` } })))
  return { ...f, read, post, remote, initial: await read() }
}

for (const [name, tree] of Object.entries(trees)) test(`嵌套组删除的依赖与执行器一致：${name}，所有叶子子集`, async t => {
  const { initial } = await setup(t, tree), snapshot = initial.snapshot
  const leaves = tree.filter(row => row[2] !== 'group').map(([id]) => `shape:${id}`)
  for (let mask = 1; mask < 1 << leaves.length; mask++) {
    const ids = leaves.filter((_, i) => mask & 1 << i)
    for (const ordered of [ids, [...ids].reverse()]) {
      const commands = [{ type: 'delete', ids: ordered }], dependencies = new Set(getRecordDependencies(snapshot, commands).ids)
      const { changes } = executeCanvasCommands(snapshot, commands)
      const missed = [...Object.keys(changes.updated), ...Object.keys(changes.removed)].filter(id => !dependencies.has(id))
      assert.deepEqual(missed, [], `删 ${ordered} 漏收`)
      // The far page sibling matters only when the outermost group dissolves.
      assert.equal(dependencies.has('shape:far'), Object.hasOwn(changes.removed, 'shape:outer'), `删 ${ordered} 的外部同级判断错误`)
    }
  }
})

test('真实HTTP：内组删一项、提升一项后外组还有两项，远处同级变化照样放行', async t => {
  const f = await setup(t, [['outer', null, 'group'], ['inner', 'outer', 'group'], ['a', 'inner'], ['b', 'inner'], ['mate', 'outer']])
  const operations = [{ type: 'delete', ids: ['shape:a'] }], recordBasis = basisFor(f.initial.snapshot, operations)
  await f.remote([{ type: 'update', id: 'shape:far', changes: { x: 5000 } }])
  const saved = await f.post('/api/canvas/operations', { expectedRevision: f.initial.revision, operations, recordBasis })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  const { store } = saved.body.snapshot
  assert.equal(store['shape:inner'], undefined); assert.equal(store['shape:b'].parentId, 'shape:outer'); assert.equal(store['shape:far'].x, 5000)
})

for (const [label, tree, ids] of [
  ['先删的是内组成员', [['outer', null, 'group'], ['inner', 'outer', 'group'], ['a', 'inner'], ['b', 'inner'], ['mate', 'outer']], ['a', 'mate']],
  ['外组先检查、内组后解散', [['outer', null, 'group'], ['a', 'outer'], ['mate', 'outer'], ['inner', 'outer', 'group'], ['x', 'inner'], ['y', 'inner']], ['a', 'x', 'y']],
  ['两个内组同时提升', [['outer', null, 'group'], ['in1', 'outer', 'group'], ['a', 'in1'], ['b', 'in1'], ['in2', 'outer', 'group'], ['c', 'in2'], ['d', 'in2']], ['a', 'b', 'c']],
]) test(`真实HTTP：外组最后只剩一项要解组（${label}），正常一次撤销恢复，后到的外组绑定拒绝`, async t => {
  const f = await setup(t, tree), operations = [{ type: 'delete', ids: ids.map(id => `shape:${id}`) }], recordBasis = basisFor(f.initial.snapshot, operations)
  const saved = await f.post('/api/canvas/operations', { expectedRevision: f.initial.revision, operations, recordBasis })
  assert.equal(saved.status, 200, JSON.stringify(saved.body)); assert.equal(saved.body.snapshot.store['shape:outer'], undefined)
  const undone = await f.post('/api/canvas/undo', { expectedRevision: saved.body.revision })
  assert.equal(undone.status, 200); assert.deepEqual(undone.body.snapshot, f.initial.snapshot)
  await f.remote([shape('arrow', 'arrow', null, 2000), bind('late', 'shape:arrow', 'shape:outer')])
  const before = await f.read(), refused = await f.post('/api/canvas/operations', { expectedRevision: f.initial.revision, operations, recordBasis })
  assert.equal(refused.status, 409, JSON.stringify(refused.body)); assert.deepEqual(await f.read(), before)
  // Caught by the dependency rule itself, not only by the #246 write guard.
  assert.doesNotMatch(refused.body.error, /服务端依赖未覆盖/)
})
