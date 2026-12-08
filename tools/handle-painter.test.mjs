import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { createConnectionContext, getConnectionGeometry } from '../renderer/geometry.js'
import { connectionView } from '../renderer/connection-view.js'
import { createAnchorLines, dashesOf, paintAnchors } from '../renderer/anchor-painter.js'
import { paintPlaces, paintPoints, paintSelectionHandles } from '../renderer/handle-painter.js'
import { GroupFrame } from '../renderer/group-frame.js'
import { checkedHints } from '../renderer/outlines.js'
import { createOutlinePainter } from '../renderer/outline-painter.js'
import { createOutlinePaths, outlineIds } from '../renderer/outline-paths.js'
import { checkedOverlays } from '../renderer/overlays.js'

// What a program fault in the renderer or the content channel carries: which part, and in English what went wrong (#545).
const badAnchor = { code: 'overlays', detail: /^An anchor needs finite canvas/ }

const paint = Object.freeze({ color: 'blue', handleFill: 'board', pointFill: 'white', halo: 'halo', anchor: 'grey', stroke: 1.5, dash: 4, period: 8, hint: 2.5, corner: 8, point: 4, pointSmall: 3, haloRadius: 12, haloSmall: 8, haloTouch: 20, cropWidth: 8 / 3, cropArm: 8, cropBar: 16, rotateOffset: 15.75, rotateRadius: 4.5, barWidth: 4, barLength: 18, anchorStroke: 2, anchorInset: 4, anchorCross: 3, anchorRing: 4 })
const round = (value, by = 1e6) => Math.round(value * by) / by + 0
// Records every mark with where it lands on the screen, in CSS pixels of the canvas.
function recorder(ratio) {
  const marks = []; let matrix, path = []
  const place = (x, y) => [round((matrix[0] * x + matrix[2] * y + matrix[4]) / ratio), round((matrix[1] * x + matrix[3] * y + matrix[5]) / ratio)]
  const scale = () => round(Math.hypot(matrix[0], matrix[1]) / ratio)
  const context = { dash: [], setTransform: (...values) => { matrix = values }, setLineDash: values => { context.dash = [...values] },
    beginPath() { path = [] }, moveTo: (x, y) => path.push(place(x, y)), lineTo: (x, y) => path.push(place(x, y)), arc: (x, y, r, from, to) => path.push({ at: place(x, y), r: round(r * scale()), from: round(from), to: round(to) }), roundRect: (x, y, w, h, r) => path.push({ bar: place(x + w / 2, y + h / 2), w, h, r, way: round(Math.atan2(matrix[1], matrix[0])) }),
    closePath() { path.closed = true }, fill: () => marks.push(['fill', context.fillStyle, path]), stroke: () => marks.push(['stroke', context.strokeStyle, round(context.lineWidth * scale()), path, context.dash.map(length => round(length * scale())), round((context.lineDashOffset || 0) * scale()), context.lineCap, context.lineJoin]),
    fillRect: (x, y, w, h) => marks.push(['fillRect', context.fillStyle, place(x + w / 2, y + h / 2), round(w * scale()), round(h * scale()), round(Math.atan2(matrix[1], matrix[0]))]), strokeRect: (x, y, w, h) => marks.push(['strokeRect', context.strokeStyle, place(x + w / 2, y + h / 2), round(w * scale()), round(context.lineWidth * scale()), context.lineJoin]) }
  return { context, take: () => marks.splice(0) }
}
const every = run => { for (const z of [.25, 1, 4]) for (const ratio of [1, 2]) run({ view: { x: 20, y: -30, z }, ratio, paint }, z, recorder(ratio)) }

test('四角：8 像素方块、画板底色、骑边 1.5 的线、尖角；跟着对象转；藏起来的和边柄不画', () => every((step, z, r) => {
  const rotation = .4, corner = (id, x, y, more) => ({ id, kind: 'resize', corner: true, x, y, ...more })
  paintSelectionHandles(r.context, step, { bounds: { x: 100, y: 60 }, rotation, handles: [corner('top_left', 0, 0), corner('top_right', 80, 0, { hidden: true }), { id: 'left', kind: 'resize', x: 0, y: 20 }, { id: 'top_left', kind: 'rotate', x: 0, y: 0, directionX: -1, directionY: -1 }, corner('bottom_right', 80, 40)] })
  const spot = (x, y) => [round((100 + x * Math.cos(rotation) - y * Math.sin(rotation) + 20) * z), round((60 + x * Math.sin(rotation) + y * Math.cos(rotation) - 30) * z)]
  assert.deepEqual(r.take(), [spot(0, 0), spot(80, 40)].flatMap(place => [['fillRect', 'board', place, 8, 8, .4], ['strokeRect', 'blue', place, 8, 1.5, 'miter']]))
}))

test('手指的旋转柄在框外 15.75 像素，跟着转；文字的横条 4×18 圆头；鼠标的旋转区不画', () => every((step, z, r) => {
  const rotation = Math.PI / 6, box = handles => paintSelectionHandles(r.context, step, { bounds: { x: 0, y: 0 }, rotation, handles })
  box([{ id: 'touch', kind: 'rotate', touch: true, x: 50, y: 0, directionX: 0, directionY: -1 }])
  const at = [round((50 * Math.cos(rotation) + 20) * z + 15.75 * Math.sin(rotation)), round((50 * Math.sin(rotation) - 30) * z - 15.75 * Math.cos(rotation))], ring = { at, r: 4.5, from: 0, to: round(Math.PI * 2) }
  const [fill, stroke] = r.take(); assert.deepEqual(fill, ['fill', 'board', [ring]]); assert.deepEqual(stroke.slice(0, 4), ['stroke', 'blue', 1.5, [ring]])
  box([{ id: 'touch', kind: 'rotate', touch: true, x: 0, y: 20, directionX: -1, directionY: 0 }]); assert.deepEqual(r.take()[0][2][0].at, [round((-20 * Math.sin(rotation) + 20) * z - 15.75 * Math.cos(rotation)), round((20 * Math.cos(rotation) - 30) * z - 15.75 * Math.sin(rotation))], '左边的')
  box([{ id: 'left', kind: 'resize', bar: true, x: 0, y: 30 }]); assert.deepEqual(r.take(), [['fill', 'blue', [{ bar: [round((-30 * Math.sin(rotation) + 20) * z), round((30 * Math.cos(rotation) - 30) * z)], w: 4, h: 18, r: 2, way: round(rotation) }]]])
}))

test('裁剪框：角外一个 L，宽 8/3、沿两边伸 8，一条路径；边中间一条 16 长的；不描边、不填底，跟着转；藏起来的和旋转区不画', () => every((step, z, r) => {
  const rotation = .4, w = 80, h = 40, spot = (x, y, dx = 0, dy = 0) => [round((100 + x * Math.cos(rotation) - y * Math.sin(rotation) + 20) * z + dx * Math.cos(rotation) - dy * Math.sin(rotation)), round((60 + x * Math.sin(rotation) + y * Math.cos(rotation) - 30) * z + dx * Math.sin(rotation) + dy * Math.cos(rotation))]
  const draw = (...handles) => { paintSelectionHandles(r.context, step, { kind: 'crop', bounds: { x: 100, y: 60 }, rotation, handles }); return r.take() }, corner = (id, x, y) => ({ id, kind: 'resize', corner: true, x, y }), side = (id, x, y) => ({ id, kind: 'resize', corner: false, edge: true, x, y })
  const wide = 8 / 3, arm = 8
  for (const [id, x, y, ox, oy] of [['top_left', 0, 0, -1, -1], ['top_right', w, 0, 1, -1], ['bottom_right', w, h, 1, 1], ['bottom_left', 0, h, -1, 1]]) {
    const [[fill, color, path], ...more] = draw(corner(id, x, y)); assert.deepEqual([fill, color, path.closed, more], ['fill', 'blue', true, []], id)
    assert.deepEqual([...path], [[wide, wide], [-arm, wide], [-arm, 0], [0, 0], [0, -arm], [wide, -arm]].map(([dx, dy]) => spot(x, y, dx * ox, dy * oy)), id)
  }
  for (const [id, x, y, dx, dy, sizes] of [['top', w / 2, 0, 0, -wide / 2, [16, wide]], ['bottom', w / 2, h, 0, wide / 2, [16, wide]], ['left', 0, h / 2, -wide / 2, 0, [wide, 16]], ['right', w, h / 2, wide / 2, 0, [wide, 16]]]) assert.deepEqual(draw(side(id, x, y)), [['fillRect', 'blue', spot(x, y, dx, dy), ...sizes.map(v => round(v)), rotation]], id)
  assert.deepEqual(draw({ ...corner('top_left', 0, 0), hidden: true }, { ...side('top', w / 2, 0), hidden: true }, { id: 'top_left', kind: 'rotate', x: 0, y: 0, directionX: -1, directionY: -1 }), [])
  const ring = draw({ id: 'touch', kind: 'rotate', touch: true, x: w / 2, y: h, directionX: 0, directionY: 1 }); assert.deepEqual(ring.map(mark => mark.slice(0, 2)), [['fill', 'board'], ['stroke', 'blue']]); assert.deepEqual(ring[0][2][0].at, spot(w / 2, h, 0, 15.75))
}))

test('圆点：半径 4 白底蓝边；光晕在最下面；手指的光晕更大、能加的点更小；便签是朝外的半圆', () => every((step, z, r) => {
  const spot = (x, y) => [round((x + 20) * z), round((y - 30) * z)], circle = (x, y, radius) => ({ at: spot(x, y), r: radius, from: 0, to: round(Math.PI * 2) })
  const handles = [{ id: 'a', kind: 'vertex', x: 10, y: 20 }, { id: 'm', kind: 'create', x: 60, y: 20 }, { id: 'b', kind: 'vertex', x: 110, y: 20 }], brief = () => r.take().map(mark => [mark[0], mark[1], ...(mark[0] === 'stroke' ? [mark[2], ...mark[3]] : mark[2])])
  const ring = (x, radius) => [['fill', 'white', circle(x, 20, radius)], ['stroke', 'blue', 1.5, circle(x, 20, radius)]]
  paintPoints(r.context, step, { kind: 'connection', handles, activeId: 'b' }); assert.deepEqual(brief(), [['fill', 'halo', circle(110, 20, 12)], ...ring(10, 4), ...ring(60, 4), ...ring(110, 4)])
  paintPoints(r.context, step, { kind: 'connection', handles, touch: true, activeId: 'a' }); assert.deepEqual(brief(), [['fill', 'halo', circle(10, 20, 20)], ...ring(10, 4), ...ring(60, 3), ...ring(110, 4)])
  paintPoints(r.context, step, { kind: 'connection', handles: handles.map(handle => ({ ...handle, hidden: handle.id === 'm' })) }); assert.deepEqual(brief(), [...ring(10, 4), ...ring(110, 4)]); paintPoints(r.context, step, { kind: 'connection', handles: handles.slice(0, 1), activeId: 'gone' }); assert.deepEqual(brief(), ring(10, 4))
  paintPoints(r.context, step, { kind: 'note', handles: [{ id: 'right', x: 10, y: 20, angle: .5 }], activeId: 'right' }); assert.deepEqual(r.take(), [['fill', 'halo', [circle(10, 20, 12)]], ['fill', 'blue', [{ at: spot(10, 20), r: 3, from: round(.5 - Math.PI / 2), to: round(.5 + Math.PI / 2) }]]])
}))

test('虚线：比锚点短一截，两头各留 4，其余分段；一两段占三分之一，三段起占一半；太短是实线，再短没有', () => {
  const of = (length, precise = false) => { const value = dashesOf(length, precise, paint); return value && [round(value.drawn), ...value.pattern.map(v => round(v))] }
  // drawn = length - 4 at an object, length - 3√2 at a spot; room = drawn - 8.
  assert.deepEqual(of(4), null); assert.deepEqual(of(4.1), [.1]); assert.deepEqual(of(19.9), [15.9], '放不下一段'); assert.deepEqual(of(20), [16, round(8 / 3), round(8 / 3)]); assert.deepEqual(of(35.9), [31.9, round(23.9 / 3), round(23.9 / 3)], '两段'); assert.deepEqual(of(36), [32, 4, 6], '三段'); assert.deepEqual(of(112), [108, round(100 / 24), round(100 / 22)])
  assert.deepEqual(of(3 * Math.SQRT2, true), null); assert.deepEqual(of(3 * Math.SQRT2 + 32, true), [32, 4, 6]); assert.deepEqual(of(0), null)
})

const geo = (id, x, y, rest = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, ...rest, props: { w: 100, h: 80, fill: 'solid', dash: 'solid', ...rest.props } })
const arrow = (x, y, w, props, rest) => ({ type: 'create_shape', id: 'shape:r', shapeType: 'arrow', x, y, ...rest, props: { start: { x: 0, y: 0 }, end: { x: w, y: 0 }, dash: 'solid', ...props } })
const bind = (target, props) => ({ type: 'put', record: { id: `binding:${props?.terminal || 'end'}`, typeName: 'binding', type: 'arrow', fromId: 'shape:r', toId: `shape:${target}`, meta: {}, props: { terminal: 'end', normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none', ...props } } })
function board(...commands) { const store = createCanvasStore(), { snapshot } = executeCanvasCommands(createCanvasSnapshot(), commands); store.loadStoreSnapshot(snapshot); const read = createAnchorLines(store); return { store, read, line: id => read(id || 'shape:r'), geometry: () => getConnectionGeometry(store.get('shape:r'), createConnectionContext(store.allRecords())) } }

test('虚线从箭头尖沿走线走到锚点；精确的记方向；没有绑定、连到底的没有；两头各算各的', () => {
  const b = board(geo('a', 300, 0), arrow(0, 40, 200), bind('a')), [line, ...others] = b.line(); assert.deepEqual(others, [])
  assert.deepEqual([line.origin, line.path.points.at(-1), line.anchor, line.precise, line.angle], [{ x: 0, y: 40 }, { x: 350, y: 0 }, { x: 350, y: 0 }, false, 0]); const tip = line.path.points[0].x; assert.ok(tip > 280 && tip < 300, String(tip)); assert.ok(Math.abs(b.geometry().path.at(1).x - tip) < 1e-9, '从画出来的尖开始')
  assert.deepEqual(b.line('shape:a'), []); assert.deepEqual(b.line('shape:none'), []); assert.deepEqual(b.read(null), []); assert.deepEqual(b.read(undefined), [])
  assert.deepEqual(board(geo('a', 300, 0), arrow(0, 40, 200)).line(), [], '没有绑定'); assert.deepEqual(board(geo('a', 300, 0), arrow(0, 40, 200), bind('a', { isExact: true, isPrecise: true })).line(), [], '连到底')
  const precise = board(geo('a', 300, 0), arrow(0, 40, 200), bind('a', { isPrecise: true, normalizedAnchor: { x: .8, y: .5 } })).line()[0]; assert.deepEqual([precise.anchor, precise.precise], [{ x: 380, y: 0 }, true])
  const both = board(geo('a', 300, 0), geo('c', -300, 0), arrow(0, 40, 200), bind('a'), bind('c', { terminal: 'start' })).line(); assert.deepEqual(both.map(({ path, anchor }) => [Math.sign(path.points.at(-1).x - path.points[0].x), anchor.x]), [[-1, -250], [1, 350]], '都从尖往锚点走')
  const bent = board(geo('a', 300, 0), arrow(0, 40, 200, { bend: 60 }), bind('a')).line()[0]; assert.ok(bent.path.points.length > 2, '弯的沿弧走')
  const elbow = board(geo('a', 300, 200), arrow(0, 40, 200, { kind: 'elbow' }), bind('a')).line()[0]; assert.ok(elbow.path.points.every((p, i, all) => !i || Math.abs(p.x - all[i - 1].x) < 1e-6 || Math.abs(p.y - all[i - 1].y) < 1e-6), '折线沿折线走')
  const same = board(geo('a', 0, 0), arrow(50, 40, 200, { start: { x: 0, y: 0 }, end: { x: 0, y: 0 } }), bind('a'), bind('a', { terminal: 'start' })).line(); assert.ok(same.every(({ path, anchor, angle }) => [path.length, anchor.x, anchor.y, angle].every(Number.isFinite)), '两头在同一点')
})

test('虚线按父级和自己的旋转换到页面上；没变就是同一份，走线或父级变了才重算', () => {
  // An arrow in a group bound to something outside it is as a board from before #295
  // has it; binding it by an edit now would take it out of the group.
  const b = board(geo('a', 300, 0), arrow(0, 40, 200), geo('g', 0, 300), { type: 'group_shapes', ids: ['shape:r', 'shape:g'], groupId: 'shape:G' }); b.store.put([bind('a').record])
  const first = b.line(); assert.deepEqual([round(first[0].origin.x + first[0].anchor.x), round(first[0].origin.y + first[0].anchor.y)], [350, 40]); assert.equal(b.line(), first)
  const stop = connectionView(b.store).subscribe('shape:r', () => {}); const kept = b.line(); assert.equal(b.line(), kept)
  b.store.update('shape:G', record => ({ ...record, rotation: .3, x: record.x + 40 })); const turned = b.line()[0]; assert.notEqual(turned, kept[0])
  assert.deepEqual([round(turned.origin.x + turned.anchor.x, 1e4), round(turned.origin.y + turned.anchor.y, 1e4)], [350, 40], '目标没动，锚点还在目标中心')
  b.store.update('shape:a', record => ({ ...record, x: 400 })); const moved = b.line()[0]; assert.deepEqual([round(moved.origin.x + moved.anchor.x, 1e4), round(moved.origin.y + moved.anchor.y, 1e4)], [450, 40]); stop()
  const both = board(geo('a', 300, 0), arrow(0, 40, 200, { bend: 60 }), bind('a', { isPrecise: true, normalizedAnchor: { x: .5, y: .5 } }), { type: 'group_shapes', ids: ['shape:r', 'shape:a'], groupId: 'shape:G' }), end = connectionView(both.store).subscribe('shape:r', () => {}), [before] = both.line()
  const { x, y } = both.geometry().path.tangent(1); const start = both.geometry().path.tangent(0); assert.ok(Math.abs(before.angle - Math.atan2(y, x)) < .4 && Math.sign(before.angle) === -Math.sign(start.y), `记号跟着尖那头的方向：${before.angle}`)
  both.store.update('shape:G', record => ({ ...record, x: record.x + 70 })); const [shifted] = both.line(); assert.deepEqual([round(shifted.origin.x - before.origin.x), round(shifted.anchor.x - before.anchor.x)], [70, 0], '整组移动'); both.store.update('shape:G', record => ({ ...record, rotation: .5 })); assert.ok(Math.abs(both.line()[0].angle - before.angle - .5) < 1e-9, '整组转'); both.store.update('shape:r', record => ({ ...record, rotation: .25 })); assert.notEqual(both.line()[0].angle, before.angle); end()
  const store = createCanvasStore(); store.loadStoreSnapshot(executeCanvasCommands(createCanvasSnapshot(), [geo('a', 0, 0), geo('b', 300, 0), geo('c', 300, 300), { type: 'group_shapes', ids: ['shape:b', 'shape:c'], groupId: 'shape:G' }]).snapshot); store.update('shape:G', record => ({ ...record, parentId: 'shape:b' })); assert.deepEqual(createAnchorLines(store)('shape:b'), [], '父级成环也停得下来')
})

test('虚线 2 像素圆头，任何缩放一样粗；记号只在移动时画：对着对象是圈，对着一点是转过的叉', () => every((step, z, r) => {
  const line = more => ({ origin: { x: 10, y: 40 }, path: { length: 400 / z, slice: (from, to) => ({ points: [{ x: 0, y: 0 }, { x: to, y: 0 }] }) }, anchor: { x: 400 / z, y: 0 }, precise: false, angle: .3, ...more })
  const start = [round(30 * z), round(10 * z)], end = [round(30 * z + 400), round(10 * z)]
  paintAnchors(r.context, step, [line()], false); const [one, ...none] = r.take(); assert.deepEqual(none, []); const room = 388, count = 48
  assert.deepEqual(one, ['stroke', 'grey', 2, [start, [round(30 * z + 396), round(10 * z)]], [round(room / 2 / count), round(room / 2 / (count - 1))], -4, 'round', 'round']); assert.deepEqual(r.context.dash, [], '虚线不留给后面的')
  paintAnchors(r.context, step, [line()], true); assert.deepEqual(r.take()[1].slice(0, 5), ['stroke', 'grey', 2, [{ at: end, r: 4, from: 0, to: round(Math.PI * 2) }], []])
  paintAnchors(r.context, step, [line({ precise: true })], true); const arm = (a, b) => [round(end[0] + a * Math.cos(.3) - b * Math.sin(.3)), round(end[1] + a * Math.sin(.3) + b * Math.cos(.3))]
  assert.deepEqual(r.take()[1].slice(0, 5), ['stroke', 'grey', 2, [arm(-3, -3), arm(3, 3), arm(-3, 3), arm(3, -3)], []])
  paintAnchors(r.context, step, [line({ path: { length: 3 / z, slice: () => assert.fail('没有虚线可画') } })], false); assert.deepEqual(r.take(), [])
}))

test('操作提示：列表和编号查一遍；目标算在轮廓里，只算一次', () => {
  const hints = checkedHints({ kind: 'hints', targetId: 'shape:a', arrowId: 'shape:r', marks: true, more: 1 })
  assert.deepEqual(hints, { kind: 'hints', targetId: 'shape:a', frameId: null, arrowId: 'shape:r', places: null, marks: true }); assert.ok(Object.isFrozen(hints)); assert.deepEqual(checkedHints({ kind: 'hints' }), { kind: 'hints', targetId: null, frameId: null, arrowId: null, places: null, marks: false })
  for (const wrong of [{ targetId: 3 }, { frameId: {} }, { arrowId: 1 }, { marks: 1 }]) assert.throws(() => checkedHints({ kind: 'hints', ...wrong }), Error, JSON.stringify(wrong))
  const outline = { ids: ['shape:a', 'shape:b'], labelIds: [], hoveredId: 'shape:c' }; assert.deepEqual([...outlineIds(outline, 'shape:a')], ['shape:a', 'shape:b', 'shape:c']); assert.deepEqual([...outlineIds(outline, 'shape:d')], ['shape:a', 'shape:b', 'shape:c', 'shape:d']); assert.deepEqual([...outlineIds(undefined, 'shape:d')], ['shape:d']); assert.deepEqual([...outlineIds(null)], [])
  const note = { kind: 'note', id: 'shape:n', bounds: { x: 0, y: 0, w: 0, h: 0 }, activeId: 'top', handles: [{ id: 'top', kind: 'create', x: 1, y: 2, angle: 1 }] }, line = { ...note, kind: 'connection', touch: true, activeId: undefined, handles: [{ id: 'a', kind: 'vertex', x: 1, y: 2, hidden: true }] }, group = { kind: 'focused-group', id: 'shape:G', bounds: { x: 0, y: 0, w: 5, h: 5 } }
  const [first, second, third, fourth] = checkedOverlays([note, line, group, { kind: 'hints' }]); assert.deepEqual(first, note); assert.deepEqual(second, { kind: 'connection', id: 'shape:n', touch: true, bounds: line.bounds, handles: line.handles }); assert.deepEqual([third.kind, third.id, third.bounds], ['focused-group', 'shape:G', group.bounds]); assert.equal(fourth.kind, 'hints')
  const wrongs = [{ ...note, handles: [{ ...note.handles[0], angle: undefined }] }, { ...line, handles: [{ ...line.handles[0], kind: 'corner' }] }]
  for (const wrong of [...wrongs, { ...group, bounds: { x: 0, y: 0, w: NaN, h: 1 } }]) {
    assert.throws(() => checkedOverlays([wrong]), { detail: /overlay needs/ })
  }
})

test('接点：四个白底蓝边的圆点，光晕在它们下面，吸住接点时半径 12、在边上 8；没有点时只有光晕', () => every((step, z, r) => {
  const spot = ({ x, y }) => [round((x + 20) * z), round((y - 30) * z)], circle = (at, radius) => ({ at: spot(at), r: radius, from: 0, to: round(Math.PI * 2) }), brief = () => r.take().map(mark => [mark[0], mark[1], ...(mark[0] === 'stroke' ? [mark[2], ...mark[3]] : mark[2])])
  const points = [{ x: 60, y: 20 }, { x: 60, y: 80 }, { x: 10.5, y: 50.25 }, { x: 110, y: 50 }], rings = points.flatMap(point => [['fill', 'white', circle(point, 4)], ['stroke', 'blue', 1.5, circle(point, 4)]])
  paintPlaces(r.context, step, { points, at: null, edge: false }); assert.deepEqual(brief(), rings)
  paintPlaces(r.context, step, { points, at: points[2], edge: false }); assert.deepEqual(brief(), [['fill', 'halo', circle(points[2], 12)], ...rings])
  paintPlaces(r.context, step, { points, at: { x: 10, y: 31 }, edge: true }); assert.deepEqual(brief(), [['fill', 'halo', circle({ x: 10, y: 31 }, 8)], ...rings])
  paintPlaces(r.context, step, { points: [], at: { x: 10, y: 31 }, edge: true }); assert.deepEqual(brief(), [['fill', 'halo', circle({ x: 10, y: 31 }, 8)]])
}))

test('接点的坐标必须是有限数，是另一份、不能改', () => {
  const places = { points: [{ x: 1, y: 2 }], at: { x: 3, y: 4 }, edge: true }, checked = checkedHints({ kind: 'hints', targetId: 'shape:a', places })
  assert.deepEqual(checked.places, places); assert.notEqual(checked.places.points, places.points); for (const part of [checked.places, checked.places.points, checked.places.points[0], checked.places.at]) assert.ok(Object.isFrozen(part))
  assert.equal(checkedHints({ kind: 'hints' }).places, null); assert.equal(checkedHints({ kind: 'hints', places: { points: [], at: null, edge: false } }).places.at, null)
  const wrongs = [{ ...places, points: null }, { ...places, points: [{ x: 1, y: NaN }] }, { ...places, points: [null] }]
  wrongs.push({ ...places, at: { x: Infinity, y: 1 } })
  for (const wrong of [...wrongs, { ...places, edge: undefined }]) assert.throws(() => checkedHints({ kind: 'hints', places: wrong }), badAnchor)
})

test('虚线在轮廓下面；画框提示 2.5 像素，在轮廓上面；接点又在上面，手柄、圆点最上面；选中的组描虚线框；换主题重读令牌', () => {
  globalThis.Path2D = class { addPath() {} moveTo() {} lineTo() {} closePath() {} }
  const names = { color: '--color-overlay-selection', handleFill: '--color-overlay-handle-fill', pointFill: '--color-overlay-point-fill', halo: '--color-overlay-halo', anchor: '--color-overlay-anchor' }
  const numbers = { stroke: 'outline-stroke', dash: 'outline-dash', period: 'outline-period', hint: 'hint-stroke', corner: 'corner-size', point: 'point-radius', pointSmall: 'point-radius-small', haloRadius: 'halo-radius', haloSmall: 'halo-radius-small', haloTouch: 'halo-radius-touch', cropWidth: 'crop-width', cropArm: 'crop-arm', cropBar: 'crop-bar', rotateOffset: 'touch-rotate-offset', rotateRadius: 'touch-rotate-radius', barWidth: 'touch-bar-width', barLength: 'touch-bar-length', anchorStroke: 'anchor-stroke', anchorInset: 'anchor-inset', anchorCross: 'anchor-cross', anchorRing: 'anchor-ring' }
  let theme = 'light', reads = 0; const values = () => ({ ...Object.fromEntries(Object.entries(names).map(([key, name]) => [name, `${paint[key]}-${theme}`])), ...Object.fromEntries(Object.entries(numbers).map(([key, name]) => [`--spacing-overlay-${name}`, `${paint[key]}px`])) })
  const r = recorder(1), canvas = { width: 0, height: 0, style: {}, getContext: () => r.context, ownerDocument: { defaultView: { getComputedStyle: () => { reads++; const current = values(); return { getPropertyValue: name => current[name] ?? '' } } } } }
  Object.assign(r.context, { clearRect() {} }); const painter = createOutlinePainter(canvas); painter.resize({ w: 800, h: 600, ratio: 1 })
  const entry = { path: new globalThis.Path2D(), origin: { x: 0, y: 0 }, left: 0, top: 0, right: 50, bottom: 50 }, frame = { x: 0, y: 0, w: 80, h: 40, rotation: 0 }
  const next = { view: { x: 0, y: 0, z: 1 }, entries: [entry], groups: [frame], box: { bounds: { x: 0, y: 0, w: 9, h: 9 } }, taking: [entry], places: { points: [{ x: 7, y: 7 }], at: { x: 8, y: 8 }, edge: true }, marks: false, theme: 'light',
    anchors: [{ origin: { x: 0, y: 0 }, path: { length: 100, slice: () => ({ points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }) }, anchor: { x: 100, y: 0 }, precise: false, angle: 0 }],
    handles: { bounds: { x: 0, y: 0 }, handles: [{ id: 'top_left', kind: 'resize', corner: true, x: 0, y: 0 }] }, points: { kind: 'connection', handles: [{ id: 'a', kind: 'vertex', x: 5, y: 5 }], activeId: 'a' } }
  painter.paint(next)
  assert.deepEqual(r.take().map(mark => mark.slice(0, 3).filter(part => ['string', 'number'].includes(typeof part)).join(' ')), ['stroke grey-light 2', 'stroke blue-light 1.5', ...Array(4).fill('stroke blue-light 1.5'), 'stroke blue-light 2.5', ...Array(4).fill('fillRect blue-light'), 'fill halo-light', 'fill white-light', 'stroke blue-light 1.5', 'fillRect board-light', 'strokeRect blue-light', 'fill halo-light', 'fill white-light', 'stroke blue-light 1.5'])
  painter.paint({ ...next, view: { x: 1, y: 0, z: 1 } }); assert.equal(reads, 1, '移动画布不重读'); r.take(); theme = 'dark'; painter.paint({ ...next, theme: 'dark' }); assert.equal(reads, 2); assert.ok(r.take().some(mark => mark[1] === 'board-dark'))
  // Each of them alone is enough to show the canvas, and to repaint it.
  const bare = { ...next, entries: [], groups: [], taking: [], anchors: [], handles: null, points: null, places: null, box: null, theme: 'dark' }
  for (const key of ['groups', 'taking', 'places', 'anchors', 'handles', 'points', 'box', 'entries']) { painter.paint(bare); assert.equal(canvas.style.visibility, 'hidden', key); r.take(); painter.paint({ ...bare, [key]: next[key] }); assert.equal(canvas.style.visibility, '', key); assert.ok(r.take().length, key) }
  painter.paint({ ...next, theme: 'dark' }); r.take(); theme = 'light'; painter.paint({ ...next, theme: 'light' }); assert.ok(r.take().some(mark => mark[1] === 'board-light'), '只换主题也重画'); theme = 'dark'
  painter.paint({ ...next, marks: true, theme: 'dark' }); const count = r.take().length; painter.paint({ ...next, marks: false, theme: 'dark' }); assert.equal(r.take().length, count - 1, '记号变了要重画')
})

test('轮廓读取器：要放进去的画框单独读；没有就清空', () => {
  const b = board(geo('a', 300, 0)), read = createOutlinePaths(b.store); assert.deepEqual(read(null, null), []); const [first] = read(null, 'shape:a'); assert.deepEqual([first.left, first.top, first.right, first.bottom], [300, 0, 400, 80]); assert.equal(read(undefined, 'shape:a')[0], first); assert.deepEqual(read(null, null), []); assert.notEqual(read(null, 'shape:a')[0], first, '清空过')
})

test('组的外框：round(长/8) 段，两头各留半段 4 像素的；屏幕 1 像素圆头；太短是实线；只画正在里面的那个组', () => {
  const draw = (bounds, z, focused = 'shape:G') => { const scene = { focusedGroup: atom('focused', focused ? { id: focused, bounds } : null) }; return renderToStaticMarkup(h(GroupFrame, { scene, id: 'shape:G', camera: atom('camera', { x: 0, y: 0, z }) })) }
  assert.equal(draw({ x: 0, y: 0, w: 1, h: 1 }, 1, null), ''); assert.equal(draw({ x: 0, y: 0, w: 1, h: 1 }, 1, 'shape:other'), '')
  for (const z of [.25, 1, 4]) {
    const html = draw({ x: 5, y: 6, w: 200 / z, h: 76 / z }, z), lines = html.match(/<line[^>]*>/g), attribute = (line, name) => line.match(new RegExp(` ${name}="([^"]*)"`))?.[1]
    assert.deepEqual(lines.map(line => ['x1', 'y1', 'x2', 'y2'].map(name => round(Number(attribute(line, name))))), [[5, 6, round(5 + 200 / z), 6], [round(5 + 200 / z), 6, round(5 + 200 / z), round(6 + 76 / z)], [round(5 + 200 / z), round(6 + 76 / z), 5, round(6 + 76 / z)], [5, round(6 + 76 / z), 5, 6]])
    for (const [line, length] of [[lines[0], 200], [lines[1], 76]]) { const count = Math.round(length / 8); assert.deepEqual(attribute(line, 'stroke-dasharray').split(' ').map(v => round(v * z)), [round((length + 4) / 2 / count), round((length + 4) / 2 / (count - 1))]); assert.equal(round(attribute(line, 'stroke-dashoffset') * z), 2); assert.equal(attribute(line, 'stroke-linecap'), 'round'); assert.match(line, new RegExp(`stroke-width:calc\\(var\\(--spacing-overlay-group-stroke\\) / ${z}\\)`)); assert.match(line, /stroke:var\(--color-overlay-group\)/) }
    assert.match(html, /pointer-events:none/)
  }
  assert.doesNotMatch(draw({ x: 0, y: 0, w: 11, h: 11 }, 1), /dasharray/, '只够一段'); assert.equal((draw({ x: 0, y: 0, w: 12, h: 11 }, 1).match(/dasharray/g) || []).length, 2)
})
