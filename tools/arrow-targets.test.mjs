import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { creationFixture } from './creation-test-fixture.mjs'
import { doc, name } from './words-fixture.mjs'
import { createConnectionContext, getConnectionGeometry, getConnectionTarget } from '../renderer/geometry.js'

// What an arrow holds on to and where it ends there. Every expectation was read from
// the isolated legacy editor with native input, 2026-12-01 (K01-K11), except where
// "on purpose" says otherwise.
const create = (id, shapeType, x, y, props = {}, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...extra })
const geo = (id, x, y, w, h, props, extra) => create(id, 'geo', x, y, { w, h, dash: 'solid', fill: 'none', size: 'm', ...props }, extra)
const SO = { fill: 'solid' }, big = (id, props, extra) => geo(id, 400, 200, 200, 160, props, extra), small = (id, props, extra) => geo(id, 440, 240, 100, 80, props, extra)
const frame = (id, x = 400, y = 200, w = 200, h = 160, extra) => create(id, 'frame', x, y, { w, h, name: id }, extra)
const line = (id, x, y, dx, dy, props, extra) => create(id, 'line', x, y, { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: dx, y: dy } }, ...props }, extra)
const flat = (props, extra) => line('b', 400, 280, 160, 0, props, extra)
const zigzag = (spline = 'line') => create('b', 'line', 400, 200, { dash: 'solid', size: 'm', spline, points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 100 }, a3: { id: 'a3', index: 'a3', x: 0, y: 160 } } })
const W = line('b', 400, 200, 100, 160, { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 100, y: 160 }, a3: { id: 'a3', index: 'a3', x: 200, y: 0 }, a4: { id: 'a4', index: 'a4', x: 300, y: 160 } } })
const words = (id, x, y, text) => create(id, 'text', x, y, { size: 'm', autoSize: true, richText: doc(text) })
// A Shift-drawn polyline: one straight piece per side, as the editor records it (legacy
// draws a straight piece from its first point to its second only, #378).
const encode = points => b64Vecs.encodePoints(points.map(([x, y]) => ({ x, y, z: .5 })))
const sides = points => points.length < 3 ? [{ type: 'straight', path: encode(points) }]
  : points.slice(1).map((p, i) => ({ type: 'straight', path: encode([points[i], p]) }))
const ink = (id, type, x, y, points, props, extra) => ({ type: 'put', record: {
  id: `shape:${id}`, typeName: 'shape', type, parentId: 'page:page', index: 'a9V', x, y, rotation: 0, isLocked: false, opacity: 1, meta: {}, ...extra,
  props: { color: 'black', size: 'm', segments: sides(points), isComplete: true, isPen: false, scale: 1, scaleX: 1, scaleY: 1,
    ...(type === 'draw' && { dash: 'solid', fill: 'none', isClosed: false }), ...props },
} })
const stroke = props => ink('b', 'draw', 400, 280, [[0, 0], [160, 0]], props), ring = props => ink('b', 'draw', 400, 200, [[0, 0], [160, 0], [160, 160], [0, 160], [0, 0]], { isClosed: true, ...props }), dot = ink('b', 'draw', 480, 280, [[0, 0]]), marker = props => ink('b', 'highlight', 400, 280, [[0, 0], [160, 0]], props)
const group = (id, ...ids) => ({ type: 'group_shapes', ids: ids.map(value => `shape:${value}`), groupId: `shape:${id}` }), lock = id => ({ type: 'update', id: `shape:${id}`, changes: { isLocked: true } })
const arrow = (x = 200, y = 620, w = 40, h = 0, props, extra) => create('x', 'arrow', x, y, { dash: 'solid', size: 'm', bend: 0, start: { x: 0, y: 0 }, end: { x: w, y: h }, ...props }, extra)
const bind = (terminal, to, x, y, props) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:x', toId: `shape:${to}`, meta: {}, props: { terminal, normalizedAnchor: { x, y }, isPrecise: true, isExact: false, snap: 'none', ...props } } })
const round = value => Math.round(value * 100) / 100
const look = binding => { if (!binding) return '-'; const { normalizedAnchor: { x, y }, isPrecise, isExact, snap } = binding.props; return `${name(binding.toId)} ${round(x)},${round(y)}${isPrecise ? ' precise' : ''}${isExact ? ' exact' : ''} ${snap}` }

// An arrow whose end is dragged over the points, one after the other.
async function drag(commands, run, { z = 1, from = [200, 620, 40, 0], parent, select = [[220, 620]] } = {}) {
  const f = await creationFixture({ commands: [...commands, arrow(...from, {}, parent && { parentId: `shape:${parent}` })], measureFrameTitle: text => text.length * 7 + 12 }), state = () => f.interaction.state.get()
  try {
    f.interaction.setCamera({ x: 300 / z - 300, y: 200 / z - 200, z }); f.interaction.setTool('select')
    for (const point of select) { f.wait(); await f.click(...point) }
    assert.deepEqual(state().selectedIds, ['shape:x'])
    const tip = id => state().overlays.find(item => item.kind === 'connection').handles.find(handle => handle.id === id)
    const at = () => f.session.store.allRecords().find(record => record.typeName === 'binding'), target = () => name(state().overlays.find(item => item.kind === 'hints')?.targetId) ?? null
    const tipAt = tip('end'), end = { x: 300 + (tipAt.x - 300) * z, y: 200 + (tipAt.y - 200) * z }; f.wait(); f.pointer('move', end.x, end.y, { buttons: 0 }); f.pointer('down', end.x, end.y)
    const over = (point, extra) => { f.pointer('move', point[0] - 2, point[1], extra); f.pointer('move', ...point, extra); return look(at()) }
    return await run({ ...f, state, over, target, at, tip, up: point => f.pointer('up', ...point) })
  } finally { f.close() }
}
// [what is there, [point, what it holds on to]…]: the object, or with its anchor.
const holds = async (title, commands, rows, options) => drag(commands, ({ over, target }) => {
  for (const [x, y, expected, extra] of rows) { const result = over([x, y], extra), id = result.split(' ')[0]; assert.equal(String(expected).includes(' ') ? result : id, expected, `${title} ${x},${y}`); assert.equal(target() ?? '-', id, `${title} ${x},${y} 描边`) }
}, options)

test('组：连到组里指针下的那个，空隙里什么都不连；几层组、组里组外的箭头、进了组都一样', async () => {
  const two = [geo('b', 400, 200, 100, 100, SO), geo('c', 560, 200, 100, 100, SO)], rows = [[450, 250, 'b 0.5,0.5 center'], [530, 250, '-'], [610, 250, 'c 0.5,0.5 center']]
  await holds('组', [...two, group('g', 'b', 'c')], rows)
  await holds('两层', [...two, geo('d', 720, 200, 100, 100, SO), group('g', 'b', 'c'), group('h', 'g', 'd')], [...rows, [690, 250, '-'], [770, 250, 'd']])
  await holds('空心', [geo('b', 400, 200, 100, 100), two[1], group('g', 'b', 'c')], [[450, 250, 'b'], [530, 250, '-']])
  await holds('线条', [line('b', 400, 280, 160, 0), geo('c', 620, 200, 100, 100, SO), group('g', 'b', 'c')], [[480, 276, 'b 0.5,0 precise edge'], [590, 260, '-']])
  await holds('组在画框里', [frame('f', 300, 100, 500, 400), geo('b', 100, 100, 100, 100, SO, { parentId: 'shape:f' }), geo('c', 260, 100, 100, 100, SO, { parentId: 'shape:f' }), group('g', 'b', 'c')], [[450, 250, 'b'], [530, 250, 'f'], [610, 250, 'c']])
  const f = await creationFixture({ commands: [...two, arrow(420, 420, 100), group('g', 'b', 'c', 'x')] })
  try { // The arrow is in the group too, and selected there.
    await f.click(470, 420); f.wait(); await f.click(470, 420); assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:x']); f.wait(); f.pointer('down', 520, 420)
    for (const [x, y, id] of [[450, 250, 'b'], [530, 250, undefined], [610, 250, 'c'], [300, 500, undefined]]) { f.pointer('move', x, y); assert.equal(name(f.session.store.allRecords().find(record => record.typeName === 'binding')?.toId), id, `${x},${y}`) }
  } finally { f.close() }
})

test('锁定：锁着的跳过、连它下面的；锁着的组和画框里没锁的能连；看不见的、别的箭头不连', async () => {
  await holds('锁着的', [big('b', SO), small('c', SO), lock('c')], [[490, 280, 'b'], [420, 220, 'b']])
  await holds('只有锁着的', [big('b', SO), lock('b')], [[490, 280, '-']])
  await holds('锁着的线条', [flat(), lock('b')], [[480, 280, '-']])
  await holds('锁着的组', [geo('b', 400, 200, 100, 100, SO), geo('c', 560, 200, 100, 100, SO), group('g', 'b', 'c'), lock('g')], [[450, 250, 'b'], [530, 250, '-']])
  await holds('锁着的画框', [frame('f', 300, 100, 400, 400), small('b', { ...SO }, { parentId: 'shape:f', x: 140, y: 140 }), lock('f')], [[490, 280, 'b'], [320, 400, '-'], [304, 90, '-']])
  await holds('看不见的', [big('b', SO), { ...small('c', SO), opacity: 0 }, { type: 'update', id: 'shape:c', changes: { opacity: 0 } }], [[490, 280, 'b']])
  await holds('箭头', [big('b', SO), create('c', 'arrow', 420, 280, { start: { x: 0, y: 0 }, end: { x: 140, y: 0 } })], [[490, 280, 'b']])
  await drag([geo('b', 400, 200, 100, 100, SO), geo('c', 560, 200, 100, 100, SO), group('g', 'b', 'c')], async ({ over, target, remote }) => {
    over([450, 250]); assert.equal(target(), 'b'); await remote([lock('g')]); assert.equal(target(), 'b', '组锁上了还描它'); await remote([lock('b')]); assert.equal(target(), null, '它自己锁上了')
  })
  for (const id of ['b', 'g']) await drag([geo('b', 400, 200, 100, 100, SO), geo('c', 560, 200, 100, 100, SO), group('g', 'b', 'c')], async ({ over, target, remote }) => {
    over([450, 250]); assert.equal(target(), 'b'); await remote([{ type: 'update', id: `shape:${id}`, changes: { opacity: 0 } }]); assert.equal(target(), null, `${id} 看不见了`)
  })
})

test('线条：离中线不到 8 个屏幕像素，任何缩放、粗细、方向和两头外面都一样；连到线上最近的那一点，马上准确', async () => {
  for (const z of [.25, .5, 1, 2, 4]) await holds(`缩放 ${z}`, [line('b', 300, 240, 80, 0)], [0, 4, 7, 7.9].map(d => [300 + 40 * z, 200 + 40 * z - d, 'b 0.5,0 precise edge']).concat([8, 8.1, 10].map(d => [300 + 40 * z, 200 + 40 * z - d, '-'])), { z, from: [300, 220, 60 / z, 0], select: [[300 + 30, 200 + 20 * z]] })
  for (const size of ['s', 'm', 'l', 'xl']) await holds(size, [flat({ size })], [[480, 275, 'b'], [480, 273, 'b'], [480, 272, '-'], [480, 287, 'b'], [480, 288, '-']])
  await holds('两头', [flat()], [[400, 280, 'b 0,0 precise edge'], [393, 280, 'b 0,0 precise edge'], [392, 280, '-'], [394, 276, 'b 0,0 precise edge'], [394, 274, '-'], [567, 280, 'b 1,0 precise edge'], [568, 280, '-']])
  await holds('竖的', [line('b', 400, 280, 0, 160)], [[403, 290, 'b 0,0.06 precise edge'], [392.5, 360, 'b 0,0.5 precise edge'], [391.5, 360, '-'], [400, 273, 'b 0,0 precise edge']])
  await holds('折的', [zigzag()], [[480, 256, 'b 0.52,0.32 precise edge'], [486, 246, 'b 0.52,0.32 precise edge'], [540, 308, 'b 0.87,0.67 precise edge'], [552, 300, 'b 0.96,0.64 precise edge'], [450, 300, '-']])
  await holds('弯的', [zigzag('cubic')], [[490, 220, '-'], [540, 255, '-'], [556, 280, 'b 0.95,0.53 precise edge']])
  await holds('转过的', [flat({}, { rotation: Math.PI / 6 })], [[469, 320, 'b 0.5,0 precise edge'], [466, 324, 'b 0.49,0 precise edge'], [462, 330, '-']])
  await holds('在画框里', [frame('f', 300, 120, 400, 300), line('b', 100, 160, 160, 0, {}, { parentId: 'shape:f' })], [[480, 280, 'b 0.5,0 precise edge'], [480, 276, 'b'], [480, 290, 'f']])
  await holds('两条，连上面的', [line('b', 400, 200, 0, 160), line('c', 406, 200, 0, 160)], [[396, 290, 'b'], [399, 290, 'c'], [402, 290, 'c']])
  await holds('斜的', [line('b', 400, 280, 160, 160)], [[402, 280, 'b 0.01,0.01 precise edge'], [400, 287.5, 'b 0.02,0.02 precise edge'], [474.7, 365.3, 'b 0.5,0.5 precise edge'], [473.9, 366.1, '-']])
  // On purpose: legacy counts a sloped line only within its own box.
  await holds('斜的两头外面', [line('b', 400, 280, 160, 160)], [[398, 278, 'b 0,0 precise edge'], [396, 280, 'b 0,0 precise edge'], [394, 274, '-'], [562, 442, 'b 1,1 precise edge']])
  await drag([flat()], ({ over, dispatch, interaction, at, state }) => {
    assert.equal(over([440, 276], { altKey: true }), 'b 0.25,0 precise exact none', 'Option 不吸'); assert.equal(over([440, 276]), 'b 0.25,0 precise edge'); for (const [x, y, u] of [[396, 280, 0], [400, 276, 0], [565, 282, 1]]) assert.equal(over([x, y], { altKey: true }), `b ${u},0 precise exact none`, 'Option 在线的外面，夹到线上'); assert.equal(over([480, 280], { shiftKey: true }), '-', 'Shift 照常限制方向，限制以后不在线上就不连')
  })
})

test('笔迹：没画成圈的和线条一样，画成圈的和图形一样；点和荧光笔按画出来的', async () => {
  await holds('笔迹', [stroke()], [[480, 280, 'b 0.5,0 precise edge'], [480, 273, 'b 0.5,0 precise edge'], [480, 272, '-'], [395, 280, 'b 0,0 precise edge'], [440, 276, 'b 0.25,0 precise edge'], [391, 280, '-']])
  for (const size of ['s', 'xl']) await holds(`笔迹 ${size}`, [stroke({ size })], [[480, 287, 'b'], [480, 289, '-']])
  await holds('笔迹 Option', [stroke()], [[480, 280, 'b 0.5,0 precise exact none', { altKey: true }], [440, 276, 'b 0.25,0 precise exact none', { altKey: true }]])
  await holds('实心上的笔迹', [geo('u', 300, 100, 400, 400, SO), stroke()], [[480, 276, 'b'], [480, 270, 'u']])
  for (const fill of ['none', 'solid', 'semi']) await holds(`圈 ${fill}`, [ring({ fill })], [[480, 280, 'b 0.5,0.5 center'], [440, 240, 'b'], [402, 280, 'b'], [398, 280, '-']])
  // Legacy paints a line this short as a dot (#378), so the arrow holds its middle.
  await holds('很短的笔迹', [ink('b', 'draw', 480, 280, [[0, 0], [2, 0]])], [[481, 281, 'b 0.5,0.5 center']])
  await holds('大的点', [geo('u', 300, 100, 400, 400, SO), ink('b', 'draw', 480, 280, [[0, 0]], { size: 'xl', scale: 5 })],
    [[480, 280, 'b'], [498, 280, 'b'], [520, 280, 'u']])
  await holds('实心上的圈', [geo('u', 300, 100, 400, 400, SO), ring()], [[480, 280, 'u'], [405, 280, 'b'], [402, 280, 'b'], [398, 280, 'u']])
  await holds('实心的圈', [geo('u', 300, 100, 400, 400, SO), ring({ fill: 'solid' })], [[480, 280, 'b']])
  await holds('点', [dot], [[480, 280, 'b 0.5,0.5 center'], [481.5, 280, 'b'], [488, 280, '-']])
  await holds('荧光笔', [marker()], [[480, 280, 'b 0.5,0.5 center'], [480, 284, 'b'], [440, 290, 'b'], [480, 292, 'b'], [480, 296, '-'], [390, 280, 'b'], [384, 280, '-']])
  await holds('粗的荧光笔', [marker({ size: 'xl' })], [[480, 304, 'b'], [480, 308, '-']]); await holds('实心上的荧光笔', [geo('u', 300, 100, 400, 400, SO), marker()], [[480, 290, 'b'], [480, 300, 'u']])
})

test('叠着的：实心连它自己；空心只在离边不到 8 个单位的里面、有字的地方先算，再往里先让给下面的，下面都没有才连最小的空心', async () => {
  const P = (first, second) => [[490, 280, first], [420, 220, second]]
  for (const [title, commands, first, second] of [
    ['实心上的空心', [big('b', SO), small('c')], 'b', 'b'], ['小实心上的大空心', [small('b', SO), big('c')], 'b', 'c'], ['空心上的空心', [big('b'), small('c')], 'c', 'b'], ['小空心上的大空心', [small('b'), big('c')], 'b', 'c'], ['一样大的空心', [big('b'), big('c')], 'c', 'c'],
    ['三个空心', [big('b'), geo('d', 420, 220, 160, 120), small('c')], 'c', 'd'], ['画框上的空心', [frame('b'), small('c')], 'c', 'b'], ['实心上的画框', [small('b', SO), frame('c')], 'c', 'c'], ['空心上的画框', [small('b'), frame('c')], 'c', 'c'], ['画框里的空心', [frame('b'), geo('c', 40, 40, 100, 80, {}, { parentId: 'shape:b' })], 'c', 'b'], ['画框上的实心', [frame('b'), small('c', SO)], 'c', 'b'],
    ['空心盖着文字', [words('b', 450, 270, 'Some words'), big('c')], 'b', 'c'], ['空心盖着便签', [create('b', 'note', 400, 200, { richText: doc('Note') }), big('c')], 'b', 'b'], ['空心盖着图片', [create('b', 'image', 400, 200, { w: 200, h: 160 }), small('c')], 'b', 'b'], ['图片盖着空心', [small('c'), create('b', 'image', 400, 200, { w: 200, h: 160 })], 'b', 'b'],
    ['半透明', [big('b', SO), small('c', { fill: 'semi' })], 'c', 'b'], ['花纹', [big('b', SO), small('c', { fill: 'pattern' })], 'c', 'b'], ['有字的空心盖着实心', [big('b', SO), small('c', { richText: doc('Lab') })], 'c', 'b'], ['线条盖着空心', [big('b'), line('c', 420, 280, 160, 0)], 'c', 'b'], ['空心盖着线条和实心', [big('b', SO), line('d', 420, 280, 160, 0), small('c')], 'd', 'b'],
  ]) await holds(title, commands, P(first, second))
  for (const [z, from, select] of [[.25, [300, 420, 400, 0], [[350, 255]]], [.5, [300, 420, 200, 0], [[350, 310]]], [1, [300, 420, 40, 0], [[320, 420]]], [2, [300, 420, 40, 0], [[340, 640]]]]) {
    const at = d => [300 + (100 + d) * z, 200 + 60 * z]
    await holds(`空心的边 ${z}`, [geo('b', 300, 100, 600, 400, SO), geo('c', 400, 200, 300, 160)], [[-1, 'b'], [0, 'c'], [1, 'c'], [4, 'c'], [7.5, 'c'], [8, 'b'], [9, 'b'], [20, 'b']].map(([d, id]) => [...at(d), id]), { z, from, select })
    await holds(`画框的边 ${z}`, [frame('b', 400, 200, 300, 160), geo('c', 390, 190, 320, 180)], [[0, 'b'], [1, 'b'], [7.5, 'b'], [8, 'c'], [20, 'c']].map(([d, id]) => [...at(d), id]), { z, from, select })
  }
  await holds('两条边，连近的', [geo('b', 400, 200, 200, 160), geo('c', 403, 210, 160, 120)], [[404, 290, 'c'], [409, 290, 'c']]); await holds('两条边，近的在下面', [geo('b', 403, 220, 120, 120), geo('c', 400, 200, 200, 160)], [[404, 290, 'b'], [407, 290, 'b']]); await holds('两条边在一处', [geo('b', 400, 220, 120, 120), geo('c', 400, 200, 200, 160)], [[404, 290, 'c'], [407, 290, 'c'], [409, 290, 'b']])
  await holds('边外面', [big('b')], [[399, 280, '-'], [400, 280, 'b'], [600, 280, 'b'], [601, 280, '-'], [480, 360, 'b'], [480, 361, '-']]); await holds('实心的边外面', [big('b', SO)], [[399, 280, '-'], [400, 280, 'b'], [600, 360, 'b']])
  await holds('画框前面的空心', [geo('b', 400, 200, 200, 160), frame('c', 380, 180, 240, 200)], [[402, 290, 'c'], [500, 290, 'c'], [383, 290, 'c']]); await holds('画框边和空心', [frame('b'), geo('c', 380, 180, 240, 200)], [[402, 290, 'b'], [400, 290, 'b'], [398, 290, 'c'], [500, 290, 'c'], [383, 290, 'c']]); await holds('画框边和空心的边', [frame('b', 400, 200), geo('c', 402, 190, 240, 200)], [[404, 290, 'c'], [401, 290, 'b']])
  await holds('线条和空心的边', [line('b', 410, 200, 0, 160), geo('c', 400, 200, 200, 160)], [[403, 290, 'b'], [405, 290, 'b'], [401, 290, 'c']]); await holds('字盖着线条', [line('b', 420, 280, 160, 0), big('c', { richText: doc('Lab') })], [[500, 280, 'c'], [500, 276, 'c'], [440, 280, 'b']]); await holds('实心和边上的线条', [big('b', SO), line('c', 396, 200, 0, 160)], [[402, 290, 'c'], [405, 290, 'b']]); await holds('线条在实心下面', [line('c', 396, 200, 0, 160), big('b', SO)], [[402, 290, 'b'], [398, 290, 'c']])
  await holds('字的框', [big('b', SO), geo('c', 420, 220, 160, 120, { richText: doc('Lab') })], [[500, 280, 'c'], [500, 268, 'c'], [500, 310, 'c'], [460, 280, 'c'], [500, 240, 'b']]); await holds('没写字', [big('b', SO), geo('c', 420, 220, 160, 120)], [[500, 280, 'b']])
  for (const [title, lower, at, first] of [['空心的字', big('b', { richText: doc('Lab') }), [[500, 280], [497, 280], [500, 250], [494, 280]], 'bbbb'], ['实心的字', big('b', { ...SO, richText: doc('Lab') }), [[500, 280], [497, 280], [500, 250], [494, 280]], 'cccb'], ['线条', flat(), [[500, 280], [500, 276]], 'bb'], ['文字', words('b', 450, 270, 'Some words'), [[500, 280]], 'c']]) { const over = geo('c', 496, 200, 200, 160); await holds(`空心的边盖着${title}`, [lower, over], at.map(([x, y], i) => [x, y, first[i]])); if (title.endsWith('字') && title !== '文字') await holds(`${title}盖着空心的边`, [over, lower], at.map(([x, y]) => [x, y, 'b'])) }
  await holds('线条盖着字', [big('c', { richText: doc('Lab') }), line('b', 420, 280, 160, 0)], [[500, 280, 'b'], [500, 274, 'b']])
  await holds('按面积比大小', [big('b', { geo: 'ellipse' }), geo('c', 400, 200, 190, 160)], [[500, 280, 'b']]); await holds('菱形', [big('b', { geo: 'diamond' }), geo('c', 420, 200, 140, 160)], [[490, 280, 'b']]); await holds('更小的方框', [big('b', { geo: 'diamond' }), geo('c', 420, 200, 100, 150)], [[490, 280, 'c']]); await holds('转过的', [geo('b', 500, 180, 120, 120, {}, { rotation: Math.PI / 4 }), geo('c', 430, 200, 150, 150)], [[500, 270, 'b']])
  for (const points of [[[0, 0], [160, 0], [160, 160], [0, 160], [0, 0]], [[0, 0], [0, 160], [160, 160], [160, 0], [0, 0]]]) await holds('圈往哪边画都一样大', [small('c'), ink('b', 'draw', 400, 200, points, { isClosed: true })], [[490, 280, 'c'], [420, 220, 'b']])
  await holds('椭圆的角', [big('b', { geo: 'ellipse' })], [[405, 205, '-'], [402, 280, 'b']]); await holds('叉框里的线', [geo('b', 300, 100, 600, 400, SO), geo('c', 400, 200, 200, 160, { geo: 'x-box' })], [[430, 224, 'b'], [500, 280, 'b']])
})

test('画框：里面空处、边上、名字上都能连，箭头自己在里面也一样；名字下面的缝、裁掉的部分不连', async () => {
  for (const z of [1, 2]) { const at = (x, y) => [300 + 100 * z + x, 200 + y]; await holds(`名字 ${z}`, [frame('b')], [[0, -29, '-'], [0, -28, 'b'], [0, -14, 'b'], [0, -5, 'b'], [0, -4, 'b'], [0, -3, '-'], [0, -1, '-'], [0, 0, 'b'], [-8, -14, '-'], [-7, -14, 'b'], [25, -14, 'b'], [26, -14, '-']].map(([x, y, id]) => [...at(x, y), id]), z === 1 ? {} : { z, from: [300, 420, 40, 0], select: [[340, 640]] }) }
  await holds('名字盖着实心', [geo('c', 380, 140, 240, 100, SO), frame('b')], [[404, 186, 'b'], [404, 197, 'c'], [500, 186, 'c']])
  await holds('箭头在里面', [frame('f', 180, 140, 500, 600), geo('b', 220, 60, 200, 160, SO, { parentId: 'shape:f' })], [[480, 560, 'f'], [480, 280, 'b'], [186, 126, 'f'], [680, 400, 'f'], [682, 400, '-']], { from: [20, 480, 40, 0], parent: 'f', select: [[220, 620]] })
  await holds('裁掉的部分', [frame('f', 300, 120, 200, 300), geo('b', 100, 80, 200, 160, SO, { parentId: 'shape:f' })], [[450, 280, 'b'], [560, 280, '-']])
})

test('按住 Command、Ctrl 不连，拖动中按下马上断开、放开又连上；Option 准确到指针；Shift 不影响连', async () => {
  for (const extra of [{ metaKey: true }, { ctrlKey: true }, { metaKey: true, altKey: true }]) await holds(JSON.stringify(extra), [big('b', SO)], [[500, 280, '-', extra], [450, 250, 'b'], [450, 250, '-', extra]])
  await drag([big('b', SO)], ({ over, key, at, target }) => {
    over([450, 250]); key('Meta', { metaKey: true }); assert.equal(at(), undefined); assert.equal(target(), null); key('Meta', {}, 'key_up'); assert.equal(look(at()), 'b 0.5,0.5 center'); assert.equal(target(), 'b')
    key('Alt', { altKey: true }); assert.equal(look(at()), 'b 0.25,0.31 precise exact none'); key('Alt', {}, 'key_up')
  })
  // Elsewhere than on a Mac it is Ctrl, and the other key is none of its own.
  const f = await creationFixture({ commands: [big('b', SO)], snapModifier: 'control' })
  try { f.interaction.setTool('arrow'); const target = () => name(f.interaction.state.get().bindingTargetId); f.pointer('move', 450, 250, { buttons: 0 }); assert.equal(target(), 'b'); f.pointer('move', 450, 250, { buttons: 0, metaKey: true }); assert.equal(target(), 'b'); f.pointer('move', 450, 250, { buttons: 0, ctrlKey: true }); assert.equal(target(), null) } finally { f.close() }
})

test('箭头工具：描的就是要连的；按住 Command 不描也不连；从线条画到线条、同一条线上；一次保存一次撤销', async () => {
  const draw = async (commands, from, to, run, extra = {}) => { const f = await creationFixture({ commands }), state = () => f.interaction.state.get(); try { f.interaction.setTool('arrow'); f.pointer('move', ...from, { buttons: 0, ...extra }); const over = name(state().bindingTargetId); f.pointer('down', ...from, extra); f.pointer('move', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, extra); f.pointer('move', ...to, extra); const during = name(state().bindingTargetId); await f.pointer('up', ...to, extra); return await run({ ...f, state, over, during, bindings: Object.values(f.current().store).filter(record => record.typeName === 'binding').sort((a, b) => a.props.terminal < b.props.terminal ? 1 : -1).map(look) }) } finally { f.close() } }
  const two = [big('b', SO), geo('c', 700, 200, 100, 100, SO)]
  await draw(two, [500, 280], [750, 250], async ({ over, during, bindings, commits, session, current }) => { assert.deepEqual([over, during, bindings], ['b', 'c', ['b 0.5,0.5 center', 'c 0.5,0.5 center']]); assert.equal(commits.length, 1); await session.undo(); assert.deepEqual(Object.values(current().store).filter(record => record.typeName === 'binding' || record.type === 'arrow'), []) })
  await draw(two, [500, 280], [750, 250], ({ over, during, bindings, shapes }) => { assert.deepEqual([over, during, bindings], [null, null, []]); assert.equal(shapes().filter(shape => shape.type === 'arrow').length, 1, '照样画出来') }, { metaKey: true })
  await draw(two, [500, 280], [750, 250], ({ bindings }) => assert.deepEqual(bindings, ['b 0.5,0.5 precise exact none', 'c 0.5,0.5 precise exact none']), { altKey: true })
  await draw([...two, group('g', 'b', 'c')], [500, 280], [750, 250], ({ over, during, bindings }) => assert.deepEqual([over, during, bindings], ['b', 'c', ['b 0.5,0.5 center', 'c 0.5,0.5 center']]))
  await draw([line('b', 400, 200, 0, 160), line('c', 700, 200, 0, 160)], [404, 280], [700, 280], ({ over, bindings }) => assert.deepEqual([over, bindings], ['b', ['b 0,0.5 precise edge', 'c 0,0.5 precise edge']]))
  await draw([flat()], [420, 280], [540, 280], ({ bindings }) => assert.deepEqual(bindings, ['b 0.13,0 precise edge', 'b 0.88,0 precise edge'])); await draw([frame('b'), two[1]], [500, 280], [750, 250], ({ bindings }) => assert.deepEqual(bindings, ['b 0.5,0.5 center', 'c 0.5,0.5 center']))
  const f = await creationFixture({ commands: two })
  try { const target = () => name(f.interaction.state.get().bindingTargetId); f.interaction.setTool('arrow'); f.pointer('move', 500, 280, { buttons: 0 }); assert.equal(target(), 'b'); f.key('Meta', { metaKey: true }); assert.equal(target(), null, '停着按 Command'); f.interaction.setCamera({ x: 0, y: 1, z: 1 }); assert.equal(target(), null, '按着移画板'); f.key('Meta', {}, 'key_up'); assert.equal(target(), 'b'); f.interaction.setTool('select') } finally { f.close() }
})

test('箭头工具停着时缩放、移动画板，按新的缩放算离线条多远', async () => {
  const f = await creationFixture({ commands: [flat()] }), target = () => name(f.interaction.state.get().bindingTargetId)
  try {
    f.interaction.setTool('arrow'); f.pointer('move', 480, 274, { buttons: 0 }); assert.equal(target(), 'b')
    const zoom = z => f.interaction.setCamera({ x: 480 / z - 480, y: 274 / z - 274, z }); zoom(4); assert.equal(target(), null, '放大以后离线条 24'); zoom(.5); assert.equal(target(), 'b'); zoom(1); f.interaction.setCamera({ x: 0, y: 3, z: 1 }); assert.equal(target(), null, '画板移走'); f.interaction.setCamera({ x: 0, y: 1, z: 1 }); assert.equal(target(), 'b')
  } finally { f.close() }
})

const draws = (commands, { from = [300, 300], to = [500, 300], props, binds }) => {
  const list = [...commands, arrow(from[0], from[1], to[0] - from[0], to[1] - from[1], props), ...binds]
  return creationFixture({ commands: list }).then(f => { try { const snapshot = f.current(), context = createConnectionContext(snapshot), g = getConnectionGeometry(snapshot.store['shape:x'], context), points = g.path.points.map(p => [p.x + from[0], p.y + from[1]]); return { g, first: points[0].map(round), last: points.at(-1).map(round), length: round(g.path.length) } } finally { f.close() } })
}
const near = (actual, expected, message, by = .02) => actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= by, `${message}: ${actual} ≠ ${expected}`))

test('停在哪：线条上隔 10 加两条线宽的一半，没有箭头尖正好到线上；从另一头过来先碰到的地方；没碰到不多留', async () => {
  for (const [title, target, options, first, end] of [
    ['细到细', flat({ size: 's' }), { from: [480, 500], to: [480, 300], props: { size: 's' }, binds: [bind('end', 'b', .5, 0)] }, [480, 500], [480, 292]], ['细到粗', flat({ size: 'xl' }), { from: [480, 500], to: [480, 300], props: { size: 's' }, binds: [bind('end', 'b', .5, 0)] }, [480, 500], [480, 296]], ['粗到粗', flat({ size: 'xl' }), { from: [480, 500], to: [480, 300], props: { size: 'xl' }, binds: [bind('end', 'b', .5, 0)] }, [480, 500], [480, 300]],
    ['斜着来', flat(), { from: [300, 400], binds: [bind('end', 'b', .5, 0)] }, [300, 400], [468.77, 287.49]], ['顺着来', flat(), { from: [200, 280], binds: [bind('end', 'b', .5, 0)] }, [200, 280], [466.5, 280]], ['起点没有尖', flat(), { from: [480, 280], to: [480, 500], binds: [bind('start', 'b', .5, 0)] }, [480, 280], [480, 500]], ['起点有尖', flat(), { from: [480, 280], to: [480, 500], props: { arrowheadStart: 'arrow' }, binds: [bind('start', 'b', .5, 0)] }, [480, 293.5], [480, 500]], ['没有尖', flat(), { from: [480, 500], props: { arrowheadEnd: 'none' }, binds: [bind('end', 'b', .5, 0)] }, [480, 500], [480, 280]], ['Option', flat(), { from: [480, 500], binds: [bind('end', 'b', .5, 0, { isExact: true })] }, [480, 500], [480, 280]], ['两头同一条', flat(), { binds: [bind('start', 'b', .1, 0), bind('end', 'b', .9, 0)] }, [416, 280], [544, 280]],
    ['折线穿过', zigzag(), { from: [440, 500], binds: [bind('end', 'b', .5, .3125)] }, [440, 500], [464.25, 348.44]], ['折线穿过，起点', zigzag(), { from: [440, 500], to: [440, 500], props: { arrowheadStart: 'arrow' }, binds: [bind('start', 'b', .5, .3125)] }, [464.25, 348.44], [440, 500]], ['折线的空当', zigzag(), { from: [300, 300], binds: [bind('end', 'b', 1, .6, { isPrecise: false })] }, [300, 300], [466.58, 281.49]], ['折线前面', zigzag(), { from: [440, 100], binds: [bind('end', 'b', .5, .3125)] }, [440, 100], [476.52, 236.96]],
    ['一个对象里', big('b', SO), { binds: [bind('start', 'b', .5, .5), bind('end', 'b', .8, .8)] }, [500, 280], [560, 328]], ['一个对象里，弯的', big('b', SO), { props: { bend: 60 }, binds: [bind('start', 'b', .1, .5), bind('end', 'b', .9, .5)] }, [420, 280], [580, 280]], ['穿到对面的边', big('b', SO), { from: [300, 280], binds: [bind('end', 'b', 1, .5)] }, [300, 280], [386.5, 280]], ['从里面到里面', big('b', SO), { from: [420, 220], binds: [bind('end', 'b', .8, .8)] }, [420, 220], [549.31, 319.75]], ['从里面到边上', big('b', SO), { binds: [bind('start', 'b', .3, .5), bind('end', 'b', 1, .5)] }, [460, 280], [599.8, 280]], ['从边上到里面，两头', big('b', SO), { props: { arrowheadStart: 'arrow' }, binds: [bind('start', 'b', 0, .5), bind('end', 'b', .7, .5)] }, [400.2, 280], [540, 280]], ['从边到边', big('b', SO), { binds: [bind('start', 'b', 0, .5), bind('end', 'b', 1, .5)] }, [400.2, 280], [599.8, 280]], ['沿着边', big('b', SO), { binds: [bind('start', 'b', .1, 0), bind('end', 'b', .9, 0)] }, [420, 200.16], [580, 200.16]], ['W 的腿中间出来', W, { from: [470, 280], binds: [bind('end', 'b', 250 / 300, .5)] }, [470, 280], [536.5, 280]], ['W 外面来', W, { from: [380, 280], binds: [bind('end', 'b', 250 / 300, .5)] }, [380, 280], [436.5, 280]],
    ['从边上到里面', big('b', SO), { from: [400, 280], binds: [bind('end', 'b', .5, .5, { isPrecise: false })] }, [400, 280], [486.5, 280]],
  ]) { const drawn = await draws([target], options); near(drawn.first, first, `${title} 起点`); near(drawn.last, end, `${title} 终点`) }
  for (const bend of [60, -60]) { const drawn = await draws([flat()], { from: [300, 500], props: { bend }, binds: [bind('end', 'b', .5, 0)] }); near(drawn.last, bend > 0 ? [481.07, 293.46] : [466.6, 281.62], `弯 ${bend}`, .2) }
  // The arc leaves the box and comes back.
  const out = await draws([big('b', SO)], { props: { bend: 150 }, binds: [bind('start', 'b', .1, .5), bind('end', 'b', .9, .5)] }); near(out.first, [407.34, 360], '绕出去再回来', .3); near(out.last, [588.08, 372.69], '绕出去再回来', .3)
  const bent = await draws([zigzag()], { from: [440, 500], props: { bend: 20 }, binds: [bind('end', 'b', .5, .3125)] }); near(bent.last, [483.92, 341.74], '弯的，先碰到的', .2)
  // Legs of one shape: out of the one it starts in, into the other. Legacy draws a
  // stub of 10 at its anchor, and one the wrong way on a line (on purpose).
  const legs = await draws([zigzag()], { binds: [bind('start', 'b', .5, .3125), bind('end', 'b', .25, .90625)] }); near(legs.first, [480, 250], '两条腿'); near(legs.last, [445.26, 332.64], '两条腿', .5)
  // From inside an ellipse to the corner of its box, which is outside of it.
  near((await draws([big('b', { ...SO, geo: 'ellipse' })], { from: [500, 280], binds: [bind('end', 'b', 0, 0)] })).last, [439.83, 231.86], '椭圆框的角', .2)
  // One end in the middle of a line's box, beside the line: only the other has met it.
  const one = await draws([zigzag()], { props: { arrowheadStart: 'arrow' }, binds: [bind('start', 'b', .5, .5, { isPrecise: false }), bind('end', 'b', .25, .90625)] }); near(one.first, [480, 280], '只有一头碰到'); assert.ok(Math.abs(Math.hypot(one.last[0] - 440, one.last[1] - 345) - 13.5) < .02, `${one.last}`)
  const star = geo('b', 400, 200, 200, 160, { ...SO, geo: 'star' }), across = await draws([star], { binds: [bind('start', 'b', .2, .97), bind('end', 'b', .8, .97)] }); assert.ok(across.first[0] > 440 && across.first[0] < 470 && across.last[0] > 530 && across.last[0] < 560, `${across.first} ${across.last}`)
  const past = await draws([star], { from: [300, 360], binds: [bind('end', 'b', .8, .95)] }); assert.ok(past.last[0] < 440, `第一条腿就停 ${past.last}`)
  // On purpose: legacy draws beyond the end of a line it meets right there.
  near((await draws([zigzag()], { from: [300, 300], binds: [bind('end', 'b', 1, .625)] })).last, [546.34, 300], '折线的尖')
  const legsOf = await draws([line('b', 400, 200, 0, 160)], { from: [400, 280], to: [500, 400], binds: [bind('end', 'b', 0, .9)] }); near(legsOf.last, [400, 330.5], '起点正好在线上')
})

test('停在哪：笔迹按中线，荧光笔和点按画出来的边；折角箭头照原来的', async () => {
  for (const [title, target, end] of [['笔迹', stroke(), [471.42, 290.42]], ['荧光笔 s', marker({ size: 's' }), [463.45, 299.96]], ['荧光笔 m', marker(), [460.35, 303.86]], ['荧光笔 xl', marker({ size: 'xl' }), [449.04, 317.56]]]) near((await draws([target], { from: [200, 620], binds: [bind('end', 'b', .5, title === '笔迹' ? 0 : .5)] })).last, end, title, .75)
  // The loop is measured by its smoothed points (#378): the bottom edge lies a hair above 160.
  near((await draws([ring()], { from: [480, 500], binds: [bind('end', 'b', .5, .5)] })).last, [480, 373.43], '圈')
  near((await draws([stroke()], { from: [480, 500], binds: [bind('end', 'b', .5, 0)] })).last, [480, 293.5], '笔迹，直着来')
  const closed = getConnectionTarget((await creationFixture({ commands: [ring()] })).current().store['shape:b']), opened = getConnectionTarget((await creationFixture({ commands: [stroke()] })).current().store['shape:b'])
  assert.deepEqual([closed.open, closed.painted], [false, false])
  assert.ok(Math.abs(closed.bounds.w - 160) < 0.01 && Math.abs(closed.bounds.h - 160) < 0.01, JSON.stringify(closed.bounds))
  assert.deepEqual([opened.open, opened.painted, opened.bounds], [true, false, { x: 0, y: 0, w: 160, h: 0 }])
  // Out of one arm of a closed U into the other: where it comes back in, also from its edge.
  // Smoothed (#378), the outer edges lie a hair inside x = 400 and 600 here, so start just inside them.
  for (const from of [420, 401, 599]) {
    const U = ink('b', 'draw', 400, 200, [[0, 0], [40, 0], [40, 120], [160, 120], [160, 0], [200, 0], [200, 160], [0, 160], [0, 0]], { isClosed: true })
    const right = from < 500, end = (await draws([U], { from: [from, 240], binds: [bind('end', 'b', right ? .95 : .05, .25)] })).last
    near(end, [right ? 546.32 : 453.18, 240], `U ${from}`)
  }
  const round2 = await draws([dot], { from: [480, 500], binds: [bind('end', 'b', .5, .5)] }); near(round2.last, [480, 295.75], '点', .6)
  near((await draws([big('b', SO)], { from: [300, 280], props: { kind: 'elbow' }, binds: [bind('end', 'b', .5, .5, { isPrecise: false })] })).last, [386.5, 280], '折角')
  // An elbow that starts inside and goes around ends at the crossing next to its end.
  const elbow = await draws([big('b', SO)], { from: [380, 280], props: { kind: 'elbow' }, binds: [bind('end', 'b', .9, .5)] }); assert.ok(elbow.last[0] > 600, `折角从右边进 ${elbow.last}`)
})

test('连上以后：目标移动、转动、拉动点、解组、删除、撤销都跟着；连在整个组上的老箭头不变', async () => {
  const tip = f => { const snapshot = f.current(), g = getConnectionGeometry(snapshot.store['shape:x'], createConnectionContext(snapshot)), shape = snapshot.store['shape:x'], end = g.path.at(1); return [shape.x + end.x, shape.y + end.y].map(round) }
  for (const [title, change, moved, kept = true] of [['移动', { type: 'update', id: 'shape:b', changes: { x: 500, y: 300 } }, [573.96, 312.07]], ['转动', { type: 'update', id: 'shape:b', changes: { rotation: 1 } }, [446.39, 360.44]], ['拉一头', { type: 'update', id: 'shape:b', changes: { props: { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 120 } } } } }, [480, 353.5]], ['删除', { type: 'delete', ids: ['shape:b'] }, [480, 293.5], false]]) {
    const f = await creationFixture({ commands: [flat(), arrow(480, 500, 0, -200), bind('end', 'b', .5, 0)] })
    try { near(tip(f), [480, 293.5], title); f.session.beginGesture(); f.session.preview([change]); await f.session.commitGesture(); near(tip(f), moved, title, .1); assert.equal(Object.values(f.current().store).some(record => record.typeName === 'binding'), kept, title); await f.session.undo(); near(tip(f), [480, 293.5], `${title} 撤销`); assert.ok(Object.values(f.current().store).some(record => record.typeName === 'binding')) } finally { f.close() }
  }
  const pair = [geo('b', 400, 200, 100, 100, SO), geo('c', 560, 200, 100, 100, SO), group('g', 'b', 'c')]
  for (const [to, end] of [['g', [530, 313.5]], ['b', [450, 313.5]]]) {
    const f = await creationFixture({ commands: [...pair, arrow(to === 'g' ? 530 : 450, 500, 0, -100), bind('end', to, .5, .5, { isPrecise: false })] })
    try { near(tip(f), end, to); await f.remote([{ type: 'ungroup_shapes', ids: ['shape:g'] }]); assert.deepEqual(Object.values(f.current().store).filter(record => record.typeName === 'binding').map(record => name(record.toId)), to === 'b' ? ['b'] : [], `解组 ${to}`); if (to === 'b') near(tip(f), end, '解组') } finally { f.close() }
  }
  const f = await creationFixture({ commands: [...pair, arrow(530, 500, 0, -100), bind('end', 'g', .5, .5, { isPrecise: false })] })
  try { // Only what is dragged is bound anew.
    f.wait(); await f.click(530, 400); assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:x']); f.pointer('down', 530, 500); f.pointer('move', 560, 520); f.pointer('move', 600, 540); await f.pointer('up', 600, 540); const [binding] = Object.values(f.current().store).filter(record => record.typeName === 'binding'); assert.deepEqual([name(binding.toId), binding.props.terminal], ['g', 'end'])
    await f.remote([{ type: 'update', id: 'shape:c', changes: { x: 260 } }]); assert.ok(tip(f)[0] > 560, '组变大，连在组上的跟着')
  } finally { f.close() }
})
