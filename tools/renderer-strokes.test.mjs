import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { getShapeBounds, getShapeContour, pointInShape, getShapePageBounds } from '../renderer/geometry.js'
import { topAt } from './top-at.mjs'
import { createFixture } from './perf/fixture.mjs'
import { addStrokeLoad } from './renderer-preview/stroke-fixtures.js'

const segment = (points, type = 'free') => ({ type, path: b64Vecs.encodePoints(points.map(p => ({ z: 0.5, ...p }))) })
// A Shift-drawn polyline: one straight piece per side, as the editor records it (legacy
// draws a straight piece from its first point to its second only, #378).
const sides = points => points.slice(1).map((p, i) => segment([points[i], p], 'straight'))
const stroke = (props = {}, type = 'draw', extra = {}) => ({ id: 'shape:ink', typeName: 'shape', type, parentId: 'page:one', index: 'a1', x: 0, y: 0, rotation: 0, opacity: 1, meta: {},
  props: { color: 'black', size: 'm', scale: 1, scaleX: 1, scaleY: 1, isPen: false, isComplete: true, segments: [segment([{ x: 0, y: 0 }, { x: 100, y: 0 }], 'straight')], ...(type === 'draw' ? { dash: 'solid', fill: 'none', isClosed: false } : {}), ...props }, ...extra })

test('画笔直线按实际轮廓命中，圆头命中；外框按没有宽度的线量（#378 旧版读回），空白不拦截', () => {
  const shape = stroke()
  assert.equal(pointInShape(shape, { x: 50, y: 0 }), true)
  assert.equal(pointInShape(shape, { x: 50, y: 30 }), false)
  assert.equal(pointInShape(shape, { x: 50, y: 10 }), false); assert.equal(pointInShape(shape, { x: 50, y: 10 }, 8), true, '余量从墨边算')
  assert.equal(pointInShape(shape, { x: -0.25, y: 0 }), true)
  assert.deepEqual(getShapeBounds(shape), { x: 0, y: 0, w: 100, h: 0 })
  const contour = getShapeContour(shape)
  assert.ok(contour.overhang >= 2.25, '墨迹伸出外框的部分要交给命中索引')
  assert.ok(contour.outline.length > 2)
  assert.deepEqual(getShapeContour(shape), getShapeContour(structuredClone(shape)))
})

test('自由笔迹沿折线平滑，弯曲外框里的空白不误命中；Shift直线段可接续', () => {
  const corner = [...Array.from({ length: 21 }, (_, i) => ({ x: 0, y: i * 5 })), ...Array.from({ length: 20 }, (_, i) => ({ x: i * 5 + 5, y: 100 }))]
  const shape = stroke({ segments: [segment(corner)] })
  assert.equal(pointInShape(shape, { x: 0, y: 60 }), true)
  assert.equal(pointInShape(shape, { x: 50, y: 50 }), false)
  const mixed = stroke({ segments: [segment([{ x: 0, y: 0 }, { x: 0, y: 50 }]), segment([{ x: 0, y: 50 }, { x: 100, y: 50 }], 'straight')] })
  assert.equal(pointInShape(mixed, { x: 60, y: 50 }), true)
  assert.equal(pointInShape(mixed, { x: 60, y: 25 }), false)
})

test('闭合线保留空心，六种填充只在闭合笔迹内部命中', () => {
  const segments = sides([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 0, y: 0 }])
  for (const fill of ['none', 'semi', 'solid', 'pattern', 'lined-fill', 'fill']) {
    assert.equal(pointInShape(stroke({ segments, isClosed: true, fill }), { x: 50, y: 50 }), fill !== 'none', fill)
    assert.equal(pointInShape(stroke({ segments, isClosed: false, fill }), { x: 50, y: 50 }), false, `open ${fill}`)
  }
})

test('虚线和圆点的空隙可穿透，端帽圆点及四档实线粗细按测量值命中', () => {
  for (const [size, width] of Object.entries({ s: 3, m: 4.5, l: 6, xl: 11 })) {
    assert.equal(pointInShape(stroke({ size }), { x: 50, y: width / 2 - 0.01 }), true)
    assert.equal(pointInShape(stroke({ size }), { x: 50, y: width / 2 + 0.01 }), false)
  }
  assert.equal(pointInShape(stroke({ dash: 'dashed' }), { x: 4, y: 0 }), true)
  assert.equal(pointInShape(stroke({ dash: 'dashed' }), { x: 13.5, y: 0 }), false)
  assert.equal(pointInShape(stroke({ dash: 'dotted' }), { x: 0, y: 0 }), true)
  assert.equal(pointInShape(stroke({ dash: 'dotted' }), { x: 4.55, y: 0 }), false)
  const dot = stroke({ segments: [segment([{ x: -20, y: -10 }])] })
  assert.equal(pointInShape(dot, { x: -20, y: -10 }), true)
  assert.equal(pointInShape(dot, { x: -16, y: -6 }), false)
})

test('压感笔迹随压力变粗；荧光笔保持测得宽度，重复计算不改记录', () => {
  // A free run: a Shift straight piece fills in points of its own pressure (#390).
  const pressure = z => [segment([{ x: 0, y: 0, z }, { x: 100, y: 0, z }], 'free')]
  const thin = stroke({ dash: 'draw', isPen: true, segments: pressure(0.1) })
  const thick = stroke({ dash: 'draw', isPen: true, segments: pressure(1) })
  assert.equal(pointInShape(thin, { x: 50, y: 4 }), false)
  assert.equal(pointInShape(thick, { x: 50, y: 4 }), true)
  for (const [size, width] of Object.entries({ s: 20.16, m: 26.88, l: 40.32, xl: 49.28 })) {
    // Legacy measures and hits a marker by an outline half of 1 + its width wide (#378).
    const shape = stroke({ size, isPen: true, segments: pressure(0.1) }, 'highlight'), copy = structuredClone(shape), reach = (1 + width) / 2
    assert.equal(pointInShape(shape, { x: 50, y: reach - 0.01 }), true)
    assert.equal(pointInShape(shape, { x: 50, y: reach + 0.01 }), false)
    assert.deepEqual(getShapeContour(shape), getShapeContour(structuredClone(shape)))
    assert.deepEqual(shape, copy)
  }
})

test('非等比镜像、父子旋转、画框裁切和相机换算仍按笔迹轮廓查询', () => {
  const mirrored = stroke({ scaleX: -2, scaleY: 0.5 })
  assert.equal(pointInShape(mirrored, { x: -100, y: 1 }), true)
  assert.equal(pointInShape(mirrored, { x: 100, y: 0 }), false)
  const shape = stroke({}, 'draw', { parentId: 'shape:frame', x: 20, y: 10, rotation: Math.PI / 2 })
  const frame = { ...stroke(), id: 'shape:frame', type: 'frame', x: 100, y: 50, rotation: 0, props: { w: 80, h: 80 } }
  const snapshot = { store: { [frame.id]: frame, [shape.id]: shape } }, camera = { x: -10, y: 20, z: 2 }
  assert.equal(topAt(snapshot, { x: 220, y: 220 }, camera, 'page:one'), shape.id)
  assert.equal(topAt(snapshot, { x: 220, y: 320 }, camera, 'page:one'), null)
  const bounds = getShapePageBounds(snapshot, shape.id)
  assert.ok(Math.abs(bounds.x - 120) < 0.01 && Math.abs(bounds.h - 100) < 0.01, '外框按没有宽度的线量')
})

// Legacy rounds the fold of a stroke that goes back on itself (its smoothing stops
// short of the far end) and keeps the line's full width there (#378).
test('原路折返：折返尖被磨圆，折返处线宽不收窄；退化闭合保留接缝', () => {
  const segments = sides([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }])
  for (const isClosed of [false, true]) {
    const shape = stroke({ segments, isClosed }), tip = Math.max(...getShapeContour(shape).outlines.flat().map(p => p.x))
    assert.ok(Math.abs(getShapeBounds(shape).w - 96.455) < 0.001)
    assert.ok(tip > 98.5 && tip < 98.6, `折返尖 ${tip}`)
    assert.equal(pointInShape(shape, { x: tip - 0.05, y: 0 }), true)
    assert.equal(pointInShape(shape, { x: 94, y: 2.2 }), true)
    assert.equal(pointInShape(shape, { x: 94, y: 2.3 }), false)
  }
  const dashed = stroke({ dash: 'dashed', segments: sides([{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 0, y: 0 }]) })
  assert.equal(pointInShape(dashed, { x: 1, y: 1 }), true)
  const seam = stroke({ isClosed: true, segments: sides([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 4, y: 0 }]) })
  assert.equal(pointInShape(seam, { x: 0, y: 1 }), true)
})

test('500条笔迹负载保留原500元素和相机，新增250画笔250荧光笔共64500点', () => {
  const fixture = createFixture(500), before = structuredClone(fixture), loaded = addStrokeLoad(fixture)
  assert.deepEqual(fixture, before)
  assert.deepEqual(loaded.viewState, fixture.viewState)
  for (const [id, record] of Object.entries(fixture.snapshot.store)) assert.deepEqual(loaded.snapshot.store[id], record)
  const added = Object.values(loaded.snapshot.store).filter(r => !fixture.snapshot.store[r.id])
  assert.equal(loaded.count, 1000)
  assert.equal(added.filter(r => r.type === 'draw').length, 250)
  assert.equal(added.filter(r => r.type === 'highlight').length, 250)
  assert.equal(added.reduce((sum, r) => sum + r.props.segments.reduce((n, s) => n + b64Vecs.decodePoints(s.path).length, 0), 0), 64500)
})
