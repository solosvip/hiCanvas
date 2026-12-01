import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { fitSelection, fittedHandles, hitSelectionHandle, selectionHandleMetrics } from '../engine/interaction/selection-handles.js'
import { isTouch, pointAt } from '../engine/interaction/point-handles.js'

const touch = { pointerType: 'touch' }, geo = (id, x, y, w, h, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w, h, fill: 'solid' }, ...rest })
const line = (length, rest) => ({ type: 'create_shape', id: 'shape:line', shapeType: 'line', x: 300, y: 300, props: { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: length, y: 0 } } }, ...rest })
const arrow = (x, y, props) => ({ type: 'create_shape', id: 'shape:arrow', shapeType: 'arrow', x: 300, y: 300, props: { start: { x: 0, y: 0 }, end: { x, y }, ...props } })
const note = props => ({ type: 'create_shape', id: 'shape:note', shapeType: 'note', x: 300, y: 200, props: props || {} })
async function fixture(...commands) {
  const f = await creationFixture({ commands }), state = () => f.interaction.state.get(), of = kind => state().overlays.find(item => item.kind === kind) || null
  return { ...f, state, of, seen: () => (of('connection') || of('note'))?.handles.filter(handle => !handle.hidden).map(handle => handle.id) || [], active: () => (of('connection') || of('note'))?.activeId || null, zoom: z => f.interaction.setCamera({ x: 300 / z - 300, y: 300 / z - 300, z }), all: () => f.interaction.select('all') }
}

test('四角手柄按屏幕大小减少：两边都不到 16 剩一个，一边不到剩两个', () => {
  const box = (w, h, rotation) => ({ bounds: { x: 0, y: 0, w, h }, rotation, handles: [...['top_left', 'top_right', 'bottom_right', 'bottom_left'].map(id => ({ id, kind: 'resize', corner: true, x: id.endsWith('left') ? 0 : w, y: id.startsWith('top') ? 0 : h })), ...['left', 'right', 'top', 'bottom'].map(id => ({ id, kind: 'resize', x: 0, y: 0 })), { id: 'top_left', kind: 'rotate', x: 0, y: 0, directionX: -1, directionY: -1 }] })
  for (const z of [.5, 1, 4]) for (const [w, h, corners] of [[15.9, 15.9, 1], [8, 200, 2], [200, 15.9, 2], [16, 16, 4], [200, 16, 4]]) assert.equal(fitSelection(box(w / z, h / z), z, null).corners, corners, `${w}×${h} 缩放 ${z}`)
  const drawn = (w, h) => fittedHandles(box(w, h), fitSelection(box(w, h), 1, null)).filter(handle => handle.corner && handle.kind === 'resize' && !handle.hidden).map(handle => handle.id)
  assert.deepEqual([drawn(8, 8), drawn(8, 200), drawn(20, 20)], [['top_left'], ['top_left', 'bottom_right'], ['top_left', 'top_right', 'bottom_right', 'bottom_left']])
  assert.equal(fittedHandles(box(8, 8), fitSelection(box(8, 8), 1, null)).length, 9, '不画的角还能按')

  // A finger's own: where, and which kinds.
  const at = (w, h, type, rotation = 0, z = 1) => fitSelection(box(w / z, h / z, rotation), z, type).rotate
  for (const z of [.25, 1, 3]) for (const [w, h, where] of [[32, 8, 'top'], [31.9, 32, 'left'], [31.9, 31.9, null], [200, 160, 'top']]) assert.equal(at(w, h, 'geo', 0, z), where, `${w}×${h} 缩放 ${z}`)
  assert.equal(fitSelection(box(200, 160), 1, null).rotate, null, '鼠标没有'); assert.equal(fitSelection({ ...box(200, 160), handles: [] }, 1, 'geo').rotate, null, '转不了的没有')
  for (const type of ['image', 'video']) for (const [degrees, where] of [[0, 'bottom'], [90, 'bottom'], [144, 'bottom'], [145, 'top'], [180, 'top'], [215, 'top'], [216, 'bottom'], [300, 'bottom'], [-144, 'bottom'], [-145, 'top'], [504, 'bottom'], [540, 'top']]) assert.equal(at(200, 160, type, degrees * Math.PI / 180), where, `${type} 转 ${degrees} 度`)
  assert.equal(at(20, 160, 'image'), 'left'); assert.equal(at(200, 160, 'geo', Math.PI), 'top'); assert.equal(at(200, 160, 'several'), 'top')
  for (const [type, h, bars] of [['text', 46, true], ['text', 45.9, false], ['geo', 200, false], [null, 200, false]]) assert.equal(fitSelection(box(200, h), 1, type).bars, bars, `${type} 高 ${h}`)
  for (const [z, h, bars] of [[2, 23, true], [2, 22, false], [.5, 92, true], [.5, 90, false]]) assert.equal(fitSelection(box(200, h), z, 'text').bars, bars, `文字高 ${h} 缩放 ${z}`)
  assert.deepEqual(fittedHandles(box(8, 200), fitSelection(box(8, 200), 1, 'text')).filter(handle => handle.bar).map(handle => handle.id), ['left', 'right'], '窄的也有')
  assert.deepEqual(fittedHandles(box(200, 60), fitSelection(box(200, 60), 1, 'text')).filter(handle => handle.bar).map(handle => handle.id), ['left', 'right'])
  const turned = { top: [100, 0, 0, -1], bottom: [100, 160, 0, 1], left: [0, 80, -1, 0] }
  for (const [rotate, values] of Object.entries(turned)) { const { x, y, directionX, directionY, kind } = fittedHandles(box(200, 160), { corners: 4, rotate, bars: false }).at(-1); assert.deepEqual([x, y, directionX, directionY, kind], [...values, 'rotate'], rotate) }
})

test('手指按手柄：四角和旋转柄 22 像素内算，往里只到边长的四分之一；边不算，文字两侧的横条算', () => {
  const corner = (id, x, y) => ({ id, kind: 'resize', corner: true, x, y })
  const box = (w, h, more = []) => ({ bounds: { x: 0, y: 0, w, h }, rotation: 0, handles: [corner('top_left', 0, 0), corner('top_right', w, 0), corner('bottom_right', w, h), corner('bottom_left', 0, h), { id: 'left', kind: 'resize', x: 0, y: h / 2 }, { id: 'top_left', kind: 'rotate', x: 0, y: 0, directionX: -1, directionY: -1 }, ...more] })
  const spin = { id: 'touch', kind: 'rotate', touch: true, x: 100, y: 0, directionX: 0, directionY: -1 }
  for (const z of [.5, 1, 4]) {
    const w = 200 / z, h = 160 / z, overlay = box(w, h, [{ ...spin, x: w / 2 }]), at = (x, y) => hitSelectionHandle(overlay, { x: x / z, y: y / z }, z, selectionHandleMetrics, true)?.id || null
    for (const [x, y, id] of [[0, 0, 'top_left'], [-22, -22, 'top_left'], [-22.5, 0, null], [22, 22, 'top_left'], [22.5, 22, null], [200, 160, 'bottom_right'], [222, 182, 'bottom_right'], [178, 138, 'bottom_right'], [177, 138, null], [0, 80, null], [100, 80, null], [100, -15.75, 'touch'], [100, -37, 'touch'], [100, -38.5, null], [122, -15.75, 'touch'], [123, -15.75, null], [100, 6, 'touch'], [100, 7, null]]) assert.equal(at(x, y), id, `${x},${y} 缩放 ${z}`)
  }
  const small = box(40, 12), hit = (x, y) => hitSelectionHandle(small, { x, y }, 1, selectionHandleMetrics, true)?.id || null
  assert.deepEqual([hit(10, 3), hit(11, 3), hit(-22, -22), hit(20, 6), hit(6, 5.9)], ['top_left', null, 'top_left', null, 'top_left'], '小对象中间留给移动')
  assert.equal(hitSelectionHandle(box(20, 6), { x: 5.9, y: 2 }, 1, selectionHandleMetrics, true).id, 'top_left', '再小也有 6 像素')
  assert.equal(hit(40, 30), 'bottom_right', '框外不受边长限制'); assert.equal(hit(62, 12), 'bottom_right')
  const narrow = box(40, 16, [{ ...spin, x: 20 }]), on = (x, y) => hitSelectionHandle(narrow, { x, y }, 1, selectionHandleMetrics, true)?.id || null; assert.deepEqual([on(5, -15.75), on(20, -5.75), on(20, 5)], ['touch', 'touch', 'touch'], '旋转柄不受边长限制')
  const beside = box(20, 100, [{ ...spin, x: 0, y: 50, directionX: -1, directionY: 0 }]), by = (x, y) => hitSelectionHandle(beside, { x, y }, 1, selectionHandleMetrics, true)?.id || null; assert.deepEqual([by(-15.75, 50), by(-37, 50), by(-38.5, 50), by(6, 50), by(7, 50)], ['touch', 'touch', null, 'touch', null], '左边的旋转柄')
  const text = box(200, 60, []); text.handles[4] = { ...text.handles[4], bar: true }
  for (const [x, y, id] of [[0, 30, 'left'], [-22, 30, 'left'], [22, 30, 'left'], [23, 30, null]]) assert.equal(hitSelectionHandle(text, { x, y }, 1, selectionHandleMetrics, true)?.id || null, id, `横条 ${x}`)
  // The mouse never gets a finger's handle.
  for (const y of [-15.75, -7]) assert.equal(hitSelectionHandle(box(200, 160, [spin]), { x: 100, y }, 1), null); assert.equal(hitSelectionHandle(box(200, 160, [spin]), { x: 0, y: 80 }, 1).id, 'left')
})

test('离点 12 像素内算在点上，手指 22 像素；原有的点先于能加的点，同类取最近', () => {
  const vertex = (id, x) => ({ id, kind: 'vertex', x, y: 0 }), create = (id, x) => ({ id, kind: 'create', x, y: 0 }), handles = [vertex('a', 0), create('m', 10), vertex('b', 20)]
  const at = (x, z = 1, reach = 12) => pointAt(handles, { x, y: 0 }, z, reach)?.id || null
  assert.deepEqual([at(-12), at(-12.1), at(0), at(9), at(10), at(10.1), at(11), at(32), at(32.1)], ['a', null, 'a', 'a', 'a', 'b', 'b', 'b', null])
  assert.deepEqual([at(10, 4), at(13, 4), at(13.1, 4)], ['m', 'm', null], '放大后各自分开'); assert.deepEqual([at(-22, 1, 22), at(-22.1, 1, 22)], ['a', null]); assert.equal(pointAt([], { x: 0, y: 0 }, 1, 12), null)
  assert.deepEqual(['mouse', 'touch', 'pen', undefined, ''].map(pointerType => isTouch({ pointerType })), [false, true, true, false, false]); assert.equal(isTouch(undefined), false)
})

test('线条能加的点只在鼠标下才画，按着也画；箭头短了没有中点；离开画板都收起', async () => {
  const f = await fixture(line(240)); f.all()
  try {
    assert.deepEqual(f.seen(), ['a1', 'a2']); f.pointer('move', 420, 312); assert.deepEqual([f.seen().length, f.active(), f.state().hoveredId, f.state().handleCursor], [3, f.of('connection').handles[1].id, null, 'grab'])
    f.pointer('move', 420, 313); assert.deepEqual([f.seen(), f.active()], [['a1', 'a2'], null]); f.pointer('move', 300, 300); assert.equal(f.active(), 'a1'); f.pointer('leave', 0, 0); assert.equal(f.active(), null)
    f.pointer('move', 300, 300); f.pointer('down', 300, 300); assert.deepEqual([f.active(), f.state().handleCursor, f.state().mode, Boolean(f.of('outline'))], ['a1', 'grabbing', 'pointing', true]); f.pointer('move', 340, 340); assert.deepEqual([f.of('connection'), f.state().handleCursor], [null, 'grabbing']); f.key('Escape'); await f.pointer('up', 340, 340)
    f.pointer('move', 420, 300); const [, id] = f.seen(); f.pointer('move', 421, 300); assert.equal(f.seen()[1], id, '同一个点'); f.pointer('down', 420, 300); assert.deepEqual([f.seen()[1], f.active()], [id, id], '按着能加的点'); f.key('Escape'); await f.pointer('up', 420, 300)
    const label = await fixture(arrow(240, 0, { richText: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Label' }] }] } })); try { label.all(); label.pointer('move', 10, 10); label.pointer('down', 400, 304); assert.deepEqual([label.active(), label.state().handleCursor, Boolean(label.of('connection'))], [null, 'move', true], '按住文字不算按住点') } finally { label.close() }
  } finally { f.close() }
  for (const [label, shape, ids] of [['47', arrow(47, 0), 2], ['48', arrow(48, 0), 3], ['弯的按弧长', arrow(44, 0, { bend: 20 }), 3], ['折线中间腿短', arrow(200, 20, { kind: 'elbow' }), 2], ['折线中间腿长', arrow(200, 30, { kind: 'elbow' }), 3]]) { const g = await fixture(shape); try { g.all(); assert.equal(g.seen().length, ids, label) } finally { g.close() } }
  const z = await fixture(arrow(48, 0)); try { z.all(); z.zoom(.9); assert.equal(z.seen().length, 2, '按屏幕长度'); z.zoom(2); assert.equal(z.seen().length, 3) } finally { z.close() }
})

test('用手指选中：线条能加的点一直画，箭头 88 像素才有中点，按着才有光晕，松开就没有', async () => {
  const f = await fixture(line(240))
  try {
    await f.click(350, 300, touch); assert.deepEqual([f.state().isCoarsePointer, f.of('connection').touch, f.seen().length, f.active()], [true, true, 3, null])
    f.pointer('down', 300, 322, touch); assert.deepEqual([f.active(), f.seen().length], ['a1', 3]); await f.pointer('up', 300, 322, touch); assert.equal(f.active(), null)
    f.pointer('down', 300, 323, touch); assert.equal(f.active(), null, '超出 22 像素'); f.pointer('cancel', 300, 323, touch)
  } finally { f.close() }
  for (const [shape, id, n] of [[line(43), 'shape:line', 2], [line(44), 'shape:line', 3], [arrow(87, 0), 'shape:arrow', 2], [arrow(88, 0), 'shape:arrow', 3]]) { const g = await fixture(shape); try { g.pointer('down', 20, 20, touch); await g.pointer('up', 20, 20, touch); g.all(); assert.equal(g.seen().length, n, JSON.stringify(shape.props.end || n)) } finally { g.close() } }
})

test('手指或笔按过才算粗指针，鼠标按下才取消，移动不算', async () => {
  const f = await fixture(geo('a', 300, 200, 200, 160)), coarse = () => f.state().isCoarsePointer, extra = () => f.of('selection')?.handles.some(handle => handle.touch) || false
  try {
    assert.equal(coarse(), false); f.pointer('move', 400, 280, touch); assert.equal(coarse(), false, '手指移动'); await f.click(400, 280, touch); assert.deepEqual([coarse(), extra()], [true, true])
    f.pointer('move', 10, 10); assert.deepEqual([coarse(), extra()], [true, true], '鼠标只移动'); f.pointer('down', 400, 280); assert.deepEqual([coarse(), extra()], [false, false]); await f.pointer('up', 400, 280)
    f.pointer('move', 400, 280, { pointerType: 'pen' }); assert.equal(coarse(), false); await f.click(400, 280, { pointerType: 'pen' }); assert.equal(coarse(), true)
    f.interaction.setTool('hand'); assert.equal(f.of('selection'), undefined ?? null, '别的工具不画手柄')
  } finally { f.close() }
})

test('手指用旋转柄转，图片的在下面；按住和转的时候收起，转完才回来', async () => {
  const f = await fixture(geo('a', 300, 200, 200, 160)), extra = () => f.of('selection')?.handles.some(handle => handle.touch) || false
  try {
    await f.click(400, 280, touch); f.pointer('down', 400, 184, touch); assert.equal(extra(), false, '按住时没有手柄'); f.pointer('move', 440, 190, touch); f.pointer('move', 496, 280, touch); assert.deepEqual([f.state().mode, f.of('selection')], ['rotating', null]); await f.pointer('up', 496, 280, touch)
    assert.ok(Math.abs(f.shapes()[0].rotation - Math.PI / 2) < .02, String(f.shapes()[0].rotation)); assert.equal(extra(), true)
  } finally { f.close() }
  for (const shape of [line(200), arrow(200, 0), note()]) { const g = await fixture(shape); try { await g.click(shape.shapeType === 'note' ? 400 : 350, 300, touch); assert.equal(g.state().selectedIds.length, 1); assert.equal(g.of('selection')?.handles.some(handle => handle.touch) || false, shape.shapeType === 'note', shape.shapeType) } finally { g.close() } }
})

test('手指能加的点按屏幕长度算', async () => {
  for (const [length, z, n] of [[30, 2, 3], [80, .5, 2], [88, .5, 3]]) { const f = await fixture(line(length)); try { await f.click(300 + length / 2, 300, touch); f.zoom(z); assert.equal(f.seen().length, n, `${length} 缩放 ${z}`) } finally { f.close() } }
})

test('手指选中的框按种类和屏幕大小给柄：多个对象在上面，图片在下面，文字有横条；缩放了跟着变', async () => {
  const picture = { type: 'create_shape', id: 'shape:p', shapeType: 'image', x: 300, y: 200, props: { w: 200, h: 160 } }, word = { type: 'create_shape', id: 'shape:t', shapeType: 'text', x: 300, y: 250, props: { autoSize: false, w: 200, scale: 2, richText: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Word' }] }] } } }
  const spin = f => f.of('selection').handles.find(handle => handle.touch), bars = f => f.of('selection').handles.filter(handle => handle.bar).length
  const p = await fixture(picture); try { await p.click(400, 280, touch); assert.deepEqual([spin(p).y, spin(p).directionY], [160, 1], '图片'); await p.remote([{ type: 'update', id: 'shape:p', changes: { rotation: Math.PI } }]); assert.deepEqual([spin(p).y, spin(p).directionY], [0, -1], '倒过来的图片') } finally { p.close() }
  const many = await fixture(picture, geo('a', 600, 200, 200, 160)); try { await many.click(400, 280, touch); await many.click(700, 280, { ...touch, shiftKey: true }); assert.deepEqual([many.state().selectedIds.length, spin(many).x, spin(many).directionY], [2, 250, -1], '多个') } finally { many.close() }
  const t = await fixture(word); try { await t.click(320, 270, touch); assert.deepEqual([bars(t), spin(t).y], [2, 0], '文字'); t.zoom(.5); assert.equal(bars(t), 0, '缩小了没有横条'); t.zoom(1); assert.equal(bars(t), 2) } finally { t.close() }
  const g = await fixture(geo('a', 300, 200, 60, 100)), corners = () => g.of('selection').handles.filter(handle => handle.corner && handle.kind === 'resize' && !handle.hidden).length
  try {
    await g.click(330, 250, touch); assert.deepEqual([spin(g).directionY, corners()], [-1, 4]); g.zoom(.5); assert.deepEqual([spin(g).directionX, corners()], [-1, 4], '窄了在左边'); g.zoom(.25); assert.deepEqual([spin(g), corners()], [undefined, 2], '再小就没有'); g.zoom(.2); assert.equal(corners(), 2); g.zoom(.15); assert.equal(corners(), 1); g.zoom(2); assert.equal(corners(), 4)
    g.pointer('down', 10, 10); await g.pointer('up', 10, 10); g.all(); g.zoom(.25); assert.deepEqual([corners(), g.of('selection').handles.length], [2, 12], '鼠标'); g.zoom(.15); assert.equal(corners(), 1)
  } finally { g.close() }
})

test('便签的点是朝外的半圆；小便签只剩下面一个；手指没有；悬停时不算悬停便签', async () => {
  const f = await fixture(note())
  try {
    f.all(); assert.deepEqual(f.of('note').handles.map(({ id, x, y, angle }) => [id, x, y, Math.round(angle * 180 / Math.PI)]), [['top', 400, 200, -90], ['right', 500, 300, 0], ['bottom', 400, 400, 90], ['left', 300, 300, 180]])
    f.pointer('move', 400, 412); assert.deepEqual([f.active(), f.state().hoveredId, f.state().handleCursor], ['bottom', null, 'grab']); f.pointer('move', 400, 413); assert.equal(f.active(), null); f.pointer('move', 400, 300); assert.equal(f.state().hoveredId, 'shape:note')
    for (const [z, ids] of [[.48, 4], [.4775, 1], [.47, 1], [2, 4]]) { f.zoom(z); assert.equal(f.seen().length, ids, `缩放 ${z}`) } f.zoom(.47); assert.deepEqual(f.seen(), ['bottom']); f.zoom(1)
    f.pointer('down', 400, 411); assert.deepEqual([f.active(), f.state().hoveredId], ['bottom', null], '没移过来直接按'); f.pointer('move', 400, 414); assert.equal(f.active(), 'bottom', '按住就一直亮'); f.pointer('cancel', 400, 400); f.pointer('move', 400, 300); assert.equal(f.active(), null)
    await f.click(400, 300, touch); assert.equal(f.of('note'), null)
  } finally { f.close() }
  const turned = await fixture(note(), { type: 'update', id: 'shape:note', changes: { rotation: Math.PI / 2 } })
  try { turned.all(); assert.deepEqual(turned.of('note').handles.map(({ id, angle }) => [id, Math.round(angle * 180 / Math.PI)]), [['top', 0], ['right', 90], ['bottom', 180], ['left', -90]]) } finally { turned.close() }
})
