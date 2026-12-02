import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { shapeToPagePoint, getConnectionGeometry, getShapePageBounds } from '../renderer/geometry.js'
import { flattenPlan, flattenRenderSnapshot, FLATTEN_MERGE_GAP, MAX_FLATTEN_PARTS } from '../engine/flatten-plan.js'

const shape = (id, shapeType = 'geo', extra = {}) => ({ type: 'create_shape', id: 'shape:' + id, shapeType, ...extra })
const snapshot = commands => executeCanvasCommands(createCanvasSnapshot(), commands).snapshot

test('扁平化在原父级坐标系输出，保持原快照和祖先的旋转、透明、裁剪记录', () => {
  const source = snapshot([shape('frame', 'frame', { x: 500, y: 300, rotation: Math.PI / 2 }), shape('left', 'geo', { parentId: 'shape:frame', x: 20, y: 30 }), shape('right', 'geo', { parentId: 'shape:frame', x: 340, y: 50 }), { type: 'update', id: 'shape:frame', changes: { opacity: .5 } }])
  const before = structuredClone(source), plan = flattenPlan(source, ['shape:right', 'shape:left']), [part] = plan.parts, render = flattenRenderSnapshot(source, part)
  assert.deepEqual(plan.ids, ['shape:left', 'shape:right']); assert.equal(plan.parts.length, 1); assert.deepEqual(part.ids, plan.ids)
  assert.equal(part.parentId, 'shape:frame')
  assert.equal(part.index, source.store['shape:left'].index)
  assert.deepEqual(shapeToPagePoint(render, 'shape:left', { x: 0, y: 0 }), { x: 20, y: 30 })
  assert.deepEqual(shapeToPagePoint(source, 'shape:left', { x: 0, y: 0 }), { x: 470, y: 320 })
  assert.deepEqual(render.store['shape:frame'], before.store['shape:frame'])
  assert.deepEqual(source, before)
})

test('#236同父远距和跨父各成一组，重复和父子选择归一，整框包含后代且锁一项整次拒绝', () => {
  const source = snapshot([shape('a'), shape('b', 'geo', { x: 3000 }), shape('frame', 'frame', { y: 500 }), shape('inside', 'geo', { parentId: 'shape:frame' }), shape('near', 'geo', { x: 3000, y: 200 })])
  const far = flattenPlan(source, ['shape:b', 'shape:a', 'shape:b'])
  assert.deepEqual(far.ids, ['shape:a', 'shape:b']); assert.deepEqual(far.parts.map(part => part.ids), [['shape:a'], ['shape:b']])
  const container = flattenPlan(source, ['shape:inside', 'shape:frame'])
  assert.deepEqual(container.ids, ['shape:frame']); assert.deepEqual(new Set(container.parts[0].allIds), new Set(['shape:frame', 'shape:inside']))
  const cross = flattenPlan(source, ['shape:a', 'shape:inside'])
  assert.deepEqual(cross.parts.map(part => [part.parentId, part.ids]), [[source.store['shape:a'].parentId, ['shape:a']], ['shape:frame', ['shape:inside']]])
  // b and near are 80 apart and merge; the frame between them in layer order
  // is not selected, so their single image cannot keep its place.
  assert.throws(() => flattenPlan(source, ['shape:b', 'shape:near']), /夹有未选/)
  const locked = structuredClone(source); locked.store['shape:inside'].isLocked = true
  assert.throws(() => flattenPlan(locked, ['shape:frame']), /后代或父级已锁定/)
  locked.store['shape:inside'].isLocked = false; locked.store['shape:frame'].isLocked = true
  assert.throws(() => flattenPlan(locked, ['shape:inside']), /锁定/)
  assert.deepEqual(flattenPlan(source, []), { status: 'unavailable', reason: 'empty-selection' })
  assert.throws(() => flattenPlan(source, ['shape:missing']), /仍然存在/)
  assert.deepEqual(flattenPlan(snapshot([shape('image', 'image')]), ['shape:image']), { status: 'unavailable', reason: 'already-image' })
})

test('选中绑定箭头保留当前路线，不让未选绑定目标进入渲染，源绑定不变', () => {
  const source = snapshot([shape('target', 'geo', { x: 500 }), shape('arrow', 'arrow', { x: 10, y: 20 }), { type: 'put', record: { id: 'binding:end', typeName: 'binding', type: 'arrow', fromId: 'shape:arrow', toId: 'shape:target', props: { terminal: 'end', normalizedAnchor: { x: .5, y: .5 }, isExact: true, isPrecise: true, snap: 'none' }, meta: {} } }])
  const before = structuredClone(source), endpoint = getConnectionGeometry(source.store['shape:arrow'], source).path.at(1)
  const plan = flattenPlan(source, ['shape:arrow']), render = flattenRenderSnapshot(source, plan.parts[0])
  assert.deepEqual(getConnectionGeometry(render.store['shape:arrow'], render).path.at(1), endpoint)
  assert.notEqual(render.store['binding:end'].toId, 'shape:target')
  assert.deepEqual(plan.parts[0].allIds, ['shape:arrow']); assert.deepEqual(source, before)
})

for (const kind of ['arc', 'elbow']) test(`${kind}非精确绑定的曲线/肘线、箭头头部和标签保持同一局部几何`, () => {
  const source = snapshot([shape('frame', 'frame', { x: 250, y: 150, rotation: .35 }), shape('target', 'geo', { x: 800, y: 500, rotation: .6 }), shape('arrow', 'arrow', { parentId: 'shape:frame', x: 30, y: 40, rotation: .2, text: '曲线中文', props: { kind, bend: 85 } }), { type: 'put', record: { id: 'binding:end', typeName: 'binding', type: 'arrow', fromId: 'shape:arrow', toId: 'shape:target', props: { terminal: 'end', normalizedAnchor: { x: .1, y: .8 }, isExact: false, isPrecise: true, snap: 'none' }, meta: {} } }])
  const plan = flattenPlan(source, ['shape:arrow']), render = flattenRenderSnapshot(source, plan.parts[0]), before = getConnectionGeometry(source.store['shape:arrow'], source), after = getConnectionGeometry(render.store['shape:arrow'], render)
  assert.ok(Math.abs(before.path.length - after.path.length) < 1e-8)
  for (let n = 0; n <= 20; n++) { const a = before.path.at(n / 20), b = after.path.at(n / 20); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-7) }
  assert.ok(Math.abs(before.label.bounds.x - after.label.bounds.x) < 1e-7)
  assert.deepEqual(plan.parts[0].allIds, ['shape:arrow'])
})

// Expected values below are the legacy readings recorded beside FLATTEN_MERGE_GAP
// (runs multi-1796016337501, multi-1796016547312), not outputs of the plan.
const rect = (id, x, y, extra = {}) => shape(id, 'geo', { x, y, props: { w: 160, h: 100 }, ...extra })
const groups = (commands, ids) => partsOf(snapshot(commands), ids)
const partsOf = (source, ids) => flattenPlan(source, ids.map(id => 'shape:' + id)).parts.map(part => part.ids.map(id => id.slice(6)))
test('#236旧版读数：同父间距128合一张、128.99与129分两张，横竖分别判断', () => {
  assert.equal(FLATTEN_MERGE_GAP, 128)
  for (const [gap, expected] of [[0, 1], [128, 1], [128.99, 2], [129, 2], [1024, 2]]) assert.equal(groups([rect('a', 180, 220), rect('b', 340 + gap, 220)], ['a', 'b']).length, expected, `横向${gap}`)
  assert.equal(groups([rect('a', 180, 220), rect('b', 180, 449)], ['a', 'b']).length, 2, '竖向129')
  assert.equal(groups([rect('a', 180, 220), rect('b', 469, 449)], ['a', 'b']).length, 2, '斜向129/129')
  assert.equal(groups([rect('a', 180, 220), rect('b', 440, 420)], ['a', 'b']).length, 1, '斜向100/100：角点相距141仍合一张')
  assert.equal(groups([rect('a', 180, 220), rect('b', 400, 380)], ['a', 'b']).length, 1, '斜向60/60')
  for (const [w, h] of [[80, 50], [320, 200]]) assert.equal(groups([rect('a', 180, 220, { props: { w, h } }), rect('b', 180 + w + 129, 220, { props: { w, h } })], ['a', 'b']).length, 2, `${w}×${h}间距129`)
})

test('#236旧版读数：旋转按页面外接框，首尾相接传递合并，未选的中间对象不连接', () => {
  assert.equal(groups([rect('a', 180, 220, { rotation: .35 }), rect('b', 469, 220, { rotation: .35 })], ['a', 'b']).length, 1)
  const chain = [rect('a', 100, 240), rect('b', 388, 240), rect('c', 676, 240)]
  assert.deepEqual(groups(chain, ['c', 'a', 'b']), [['a', 'b', 'c']])
  assert.deepEqual(groups(chain, ['a', 'c']), [['a'], ['c']])
})

test('#236：跨框、框与根级、两组各成一张，各回原父级；组间层序交错放行，夹着未选对象仍整次拒绝', () => {
  const frame = (id, x, y) => shape(id, 'frame', { x, y, props: { w: 460, h: 360 } })
  const cross = snapshot([frame('frame', 30, 140), frame('other', 130, 140), rect('a', 80, 60, { parentId: 'shape:frame' }), rect('b', 0, 60, { parentId: 'shape:other' })])
  assert.deepEqual(flattenPlan(cross, ['shape:a', 'shape:b']).parts.map(part => part.parentId).sort(), ['shape:frame', 'shape:other'], '画面重叠也不跨父合并（旧版合一张）')
  const mixed = snapshot([frame('frame', 60, 140), rect('a', 40, 60, { parentId: 'shape:frame' }), rect('b', 820, 220)])
  assert.equal(flattenPlan(mixed, ['shape:a', 'shape:b']).parts.length, 2)
  assert.deepEqual(flattenPlan(mixed, ['shape:frame', 'shape:b']).parts.map(part => part.ids), [['shape:frame'], ['shape:b']])
  const interleaved = [rect('a', 180, 220), rect('b', 850, 220), rect('c', 210, 250), rect('d', 880, 250)]
  assert.deepEqual(groups(interleaved, ['a', 'b', 'c', 'd']), [['a', 'c'], ['b', 'd']], '两组相隔超过128、互不遮挡，层序交错也分两张（同旧版）')
  assert.throws(() => groups(interleaved, ['a', 'c', 'd']), /夹有未选对象/, '未选的 b 夹在 a、c 之间')
})

test('#236审定：单独成组的已有图片保留，混在组里的图片一起合成；超过上限整次拒绝', () => {
  const image = (id, x, extra = {}) => shape(id, 'image', { x, y: 240, props: { w: 160, h: 100 }, ...extra })
  const source = snapshot([image('a', 200), rect('b', 880, 250), rect('c', 1300, 250)])
  const plan = flattenPlan(source, ['shape:a', 'shape:b'])
  assert.deepEqual(plan.parts.map(part => part.ids), [['shape:b']]); assert.deepEqual(plan.kept, ['shape:a'])
  assert.deepEqual(flattenPlan(snapshot([image('a', 200), image('b', 880)]), ['shape:a', 'shape:b']), { status: 'unavailable', reason: 'already-image' })
  assert.deepEqual(groups([image('a', 200), rect('b', 390, 250)], ['a', 'b']), [['a', 'b']])
  const many = Array.from({ length: MAX_FLATTEN_PARTS + 1 }, (_, n) => rect('m' + n, n * 400, 0))
  assert.equal(groups(many.slice(0, MAX_FLATTEN_PARTS), many.slice(0, MAX_FLATTEN_PARTS).map((_, n) => 'm' + n)).length, MAX_FLATTEN_PARTS)
  assert.throws(() => groups(many, many.map((_, n) => 'm' + n)), /最多扁平化成 100 张/)
})

test('#236：组的范围按后代合并，和几何入口一致；旋转、嵌套、绑定箭头都算在内', () => {
  // A nested rotated group and an arrow bound across groups: the plan's reused
  // indices must give the same 128 edge as the public geometry entry.
  // The binding is as a board from before #295 has it: an edit binding the arrow now
  // would put it just above 'end', away from 'far'.
  const build = x => {
    const built = snapshot([
      rect('end', x + 400, 230), shape('outer', 'group', { x: 100, y: 100, rotation: .35 }), rect('a', 0, 0, { parentId: 'shape:outer' }),
      shape('inner', 'group', { parentId: 'shape:outer', x: 60, y: 120, rotation: .2 }), rect('b', 0, 0, { parentId: 'shape:inner' }), rect('c', 220, 10, { parentId: 'shape:inner' }),
      rect('far', x, 100), shape('arrow', 'arrow', { x: 0, y: 900, props: { start: { x: 0, y: 0 }, end: { x: 10, y: 10 } } }),
    ])
    built.store['binding:arrow'] = { id: 'binding:arrow', typeName: 'binding', type: 'arrow', fromId: 'shape:arrow', toId: 'shape:end', props: { terminal: 'end', normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: true, snap: 'none' }, meta: {} }
    return built
  }
  const bounds = getShapePageBounds(build(5000), 'shape:outer'), edge = bounds.x + bounds.w
  assert.deepEqual(partsOf(build(edge + 127.9), ['outer', 'far']), [['outer', 'far']])
  assert.deepEqual(partsOf(build(edge + 128.5), ['outer', 'far']), [['outer'], ['far']])
  const arrow = build(5000), tip = getShapePageBounds(arrow, 'shape:arrow')
  assert.ok(tip.x + tip.w > 5000 && tip.y - 200 < 128 && tip.y - 200 > 0, '前置：绑定的箭头实际伸到目标旁，离 far 下边不到128')
  assert.deepEqual(partsOf(arrow, ['arrow', 'far']), [['far', 'arrow']], '按绑定后的实际路线判断远近，不按记录里存的终点')
})

test('#236：数千个对象的可用性查询不随两两比较变慢', () => {
  // Pairwise comparison and per-group tree rebuilding took 2.5 s and more at this
  // size; the plan now takes well under 0.3 s, so slow CI machines stay green.
  const total = 8000, base = snapshot([rect('seed', 0, 0)]), proto = base.store['shape:seed'], page = proto.parentId
  const key = n => 'a' + String(n).split('').map(c => 'BCDEFGHIJK'[c]).join('').padStart(5, 'B')
  const board = place => { const copy = structuredClone(base); delete copy.store['shape:seed']; for (let n = 0; n < total; n++) copy.store['shape:n' + n] = { ...structuredClone(proto), id: 'shape:n' + n, index: key(n), ...place(n) }; return copy }
  const ids = Array.from({ length: total }, (_, n) => 'shape:n' + n), groupIds = Array.from({ length: total / 4 }, (_, n) => 'shape:g' + n)
  const grouped = board(n => ({ parentId: 'shape:g' + (n >> 2), x: n % 2000, y: n % 4 * 50 }))
  for (const [n, id] of groupIds.entries()) grouped.store[id] = { ...structuredClone(proto), id, type: 'group', props: {}, parentId: page, index: 'b' + key(n), x: 0, y: 0 }
  const run = (source, selection) => { const start = performance.now(); try { flattenPlan(source, selection) } catch (error) { assert.match(error.message, /一次最多/) } return performance.now() - start }
  const times = { 密集: run(board(n => ({ x: n % 60 * 5, y: n % 70 * 5 })), ids), 散开: run(board(n => ({ x: n % 90 * 400, y: (n / 90 | 0) * 400 })), ids), 大量组: run(grouped, groupIds) }
  for (const [name, time] of Object.entries(times)) assert.ok(time < 2000, `${name} 用了 ${time.toFixed(0)}ms`)
})
