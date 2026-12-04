import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { GeoShapeGeoStyle } from '@tldraw/tlschema'
import { getShapeContour, getShapeBounds, getShapeBox, pointInShape } from '../renderer/geometry.js'
import { topAt } from './top-at.mjs'

const shape = (geo, props = {}, extra = {}) => ({ id: 'shape:test', typeName: 'shape', type: 'geo', parentId: 'page:one', index: 'a1', x: 0, y: 0, rotation: 0, opacity: 1, props: { geo, w: 200, h: 120, growY: 0, scale: 1, size: 'm', fill: 'solid', dash: 'solid', ...props }, ...extra })

// Independent landmarks: these catch replacing a kind with its rectangle box.
const landmarks = {
  rectangle: [[0, 60], [-10, 60]], ellipse: [[200, 60], [10, 10]],
  triangle: [[100, 0], [10, 10]], diamond: [[0, 60], [10, 10]],
  pentagon: [[100, 0], [5, 5]], hexagon: [[100, 0], [5, 5]], octagon: [[100, 0], [5, 5]],
  star: [[100, 0], [20, 15]], rhombus: [[50, 0], [10, 10]], 'rhombus-2': [[0, 0], [190, 10]],
  oval: [[100, 0], [5, 5]], trapezoid: [[50, 0], [5, 5]],
  'arrow-right': [[200, 60], [20, 10]], 'arrow-left': [[0, 60], [180, 10]],
  'arrow-up': [[100, 0], [10, 100]], 'arrow-down': [[100, 120], [10, 20]],
  'x-box': [[0, 60], [-10, 60]], 'check-box': [[0, 60], [-10, 60]],
  heart: [[100, 120], [100, 0]], cloud: [null, [5, 5]]
}
// Kinds that do not fill their box in the legacy editor (#278, readings of 2026-12-03 scaled
// to 200 × 120): the star's bounds were 0.12 / 0 / 99.88 / 99.088 of 100 × 100, the heart's
// top 0.563 of 100.
const reach = { star: [0.24, 0, 199.76, 118.906], heart: [0, 0.676, 200, 120] }

for (const geo of GeoShapeGeoStyle.values) test(`${geo}：宽高决定闭合轮廓，轮廓点命中、中心在内、远点在外`, () => {
  const record = shape(geo), contour = getShapeContour(record)
  assert.ok(contour.outline.length >= 3)
  assert.ok(contour.outline.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)))
  const next = i => contour.outline[(i + 1) % contour.outline.length]
  assert.ok(contour.outline.every((p, i) => p.x !== next(i).x || p.y !== next(i).y), `${geo} 轮廓上有重复的相邻点`)
  assert.deepEqual(getShapeBox(record), { x: 0, y: 0, w: 200, h: 120 })
  if (!reach[geo]) assert.deepEqual(getShapeBounds(record), { x: 0, y: 0, w: 200, h: 120 })
  const [left, top, right, bottom] = reach[geo] || [0, 0, 200, 120]
  assert.ok(Math.abs(Math.min(...contour.outline.map(p => p.x)) - left) < 0.1, `${geo} left`)
  assert.ok(Math.abs(Math.max(...contour.outline.map(p => p.x)) - right) < 0.1, `${geo} right`)
  assert.ok(Math.abs(Math.min(...contour.outline.map(p => p.y)) - top) < 0.1, `${geo} top`)
  assert.ok(Math.abs(Math.max(...contour.outline.map(p => p.y)) - bottom) < 0.1, `${geo} bottom`)
  assert.equal(pointInShape(record, contour.outline[0]), true)
  assert.equal(pointInShape(record, { x: 100, y: 60 }), true)
  assert.equal(pointInShape(record, { x: -20, y: -20 }), false)
  const [edge, outside] = landmarks[geo]
  if (edge) assert.equal(pointInShape(record, { x: edge[0], y: edge[1] }), true)
  assert.equal(pointInShape(record, { x: outside[0], y: outside[1] }), false)
})

test('凹形缺口不按外框误命中，层级查询穿透缺口找到下面的形状', () => {
  const cases = [['star', { x: 20, y: 15 }], ['arrow-right', { x: 20, y: 10 }], ['arrow-left', { x: 180, y: 10 }], ['arrow-up', { x: 10, y: 100 }], ['arrow-down', { x: 10, y: 20 }], ['heart', { x: 100, y: 0 }]]
  for (const [geo, point] of cases) {
    const record = shape(geo)
    assert.equal(pointInShape(record, point), false, geo)
    const bottom = shape('rectangle', {}, { id: 'shape:bottom', index: 'a0' })
    const snapshot = { store: { 'page:one': { id: 'page:one', typeName: 'page' }, [record.id]: record, [bottom.id]: bottom } }
    assert.equal(topAt(snapshot, point), bottom.id, geo)
  }
})

test('六种填充保留无填充穿透规则；叉号和勾号的内部线也参与命中', () => {
  for (const fill of ['none', 'semi', 'solid', 'pattern', 'lined-fill', 'fill']) {
    assert.equal(pointInShape(shape('diamond', { fill }), { x: 100, y: 60 }), fill !== 'none')
  }
  assert.equal(pointInShape(shape('x-box', { fill: 'none' }), { x: 100, y: 60 }), true)
  // Halfway along the tick's first stroke: legacy (0.295, 0.5164) to (0.459, 0.7624) of the
  // centred 120 square, which starts at x 40 (#278).
  assert.equal(pointInShape(shape('check-box', { fill: 'none' }), { x: 85.24, y: 76.728 }), true)
  assert.equal(pointInShape(shape('rectangle', { fill: 'none' }), { x: 100, y: 60 }), false)
})

test('横竖胶囊的长边为直线，圆角保留半圆；尺寸变化不复用过期轮廓', () => {
  for (const [w, h] of [[200, 60], [60, 200], [60, 60]]) {
    const record = shape('oval', { w, h })
    assert.equal(pointInShape(record, { x: w / 2, y: h / 2 }), true)
    assert.equal(pointInShape(record, { x: 0, y: 0 }), false)
    assert.equal(pointInShape(record, { x: w / 2, y: 0 }), true)
    assert.equal(pointInShape(record, { x: 0, y: h / 2 }), true)
  }
  const record = shape('triangle'), initial = getShapeContour(record)
  record.props.w = 300; record.props.growY = 50
  assert.notEqual(getShapeContour(record), initial)
  assert.deepEqual(getShapeBounds(record), { x: 0, y: 0, w: 300, h: 170 })
})

test('无填充粗描边的外缘参与查询，scale 同时影响线宽', () => {
  assert.equal(pointInShape(shape('rectangle', { fill: 'none', size: 's' }), { x: -2, y: 60 }), false)
  assert.equal(pointInShape(shape('rectangle', { fill: 'none', size: 'xl' }), { x: -2, y: 60 }), true)
  assert.equal(pointInShape(shape('rectangle', { fill: 'none', size: 'xl', scale: 2 }), { x: -5, y: 60 }), true)
})

test('四档描边外缘按运行中旧版的像素量测值命中，缩放后仍一致', () => {
  // 2026-11-25: 402% screenshot, DPR 2; observed widths 2 / 3.5 / 5 / 10.
  for (const [size, width] of [['s', 2], ['m', 3.5], ['l', 5], ['xl', 10]]) {
    for (const scale of [1, 2]) {
      const record = shape('rectangle', { fill: 'none', size, scale })
      assert.equal(pointInShape(record, { x: -width * scale / 2 + 0.05, y: 60 }), true, `${size} × ${scale}: 描边内缘`)
      assert.equal(pointInShape(record, { x: -width * scale / 2 - 0.05, y: 60 }), false, `${size} × ${scale}: 描边外缘`)
    }
  }
})

// The legacy editor's drawn paths (#278), copied from its rendered SVG on 2026-12-03: running
// copy, offscreen, synthetic board, size m, no source consulted. Not computed from ours.
const legacyPaths = {
  'star 100x100': 'M 50 0 L 65.4138 32.6178 L 99.8802 37.8483 L 74.9401 63.2377 L 80.8277 99.0881 ' +
    'L 50 82.1619 L 19.1723 99.0881 L 25.0599 63.2377 L 0.1198 37.8483 L 34.5862 32.6178 Z',
  'star 300x80': 'M 150 0 L 196.2415 26.0942 L 299.6407 30.2786 L 224.8203 50.5902 L 242.483 79.2705 ' +
    'L 150 65.7295 L 57.517 79.2705 L 75.1797 50.5902 L 0.3593 30.2786 L 103.7585 26.0942 Z',
  'rhombus 200x100': 'M 38 0 L 200 0 L 162 100 L 0 100 Z',
  'rhombus-2 100x200': 'M 0 0 L 62 0 L 100 200 L 38 200 Z',
  'trapezoid 300x80': 'M 30.4 0 L 269.6 0 L 300 80 L 0 80 Z',
  'arrow-right 200x100': 'M 0 16 L 162 16 L 162 0 L 200 50 L 162 100 L 162 84 L 0 84 Z',
  'arrow-left 100x200': 'M 38 0 L 38 32 L 100 32 L 100 168 L 38 168 L 38 200 L 0 100 Z',
  'arrow-up 80x300': 'M 40 0 L 80 30.4 L 67.2 30.4 L 67.2 300 L 12.8 300 L 12.8 30.4 L 0 30.4 Z',
  'arrow-down 240x160': 'M 38.4 0 L 201.6 0 L 201.6 99.2 L 240 99.2 L 120 160 L 0 99.2 L 38.4 99.2 Z',
  'heart 100x200': 'M 50 200 C 37.5 150 0 125 0 60 C 0 -16 46.25 -16 50 45 C 53.75 -16 100 -16 100 60 C 100 125 62.5 150 50 200',
  'x-box 100x200': 'M 0 0 L 100 0 L 100 200 L 0 200 Z M 0 0 L 100 200 M 100 0 L 0 200',
  'check-box 300x80': 'M 0 0 L 300 0 L 300 80 L 0 80 Z M 133.6 41.312 L 146.72 60.992 L 170.992 21.632',
  'ellipse 300x80': 'M 0 40 C 0 17.9086 67.1573 0 150 0 C 232.8427 0 300 17.9086 300 40 C 300 62.0914 232.8427 80 150 80 C 67.1573 80 0 62.0914 0 40',
  'oval 200x100': 'M 50 100 C 22.3858 100 0 77.6142 0 50 C 0 22.3858 22.3858 0 50 0 ' +
    'L 150 0 C 177.6142 0 200 22.3858 200 50 C 200 77.6142 177.6142 100 150 100 Z',
  'oval 80x300': 'M 0 40 C 0 17.9086 17.9086 0 40 0 C 62.0914 0 80 17.9086 80 40 L 80 260 C 80 282.0914 62.0914 300 40 300 C 17.9086 300 0 282.0914 0 260 Z',
  // Legacy draws a zero-length top side here ("L 25 0"), left out: it draws nothing.
  'oval 50x50': 'M 25 50 C 11.1929 50 0 38.8071 0 25 C 0 11.1929 11.1929 0 25 0 C 38.8071 0 50 11.1929 50 25 C 50 38.8071 38.8071 50 25 50'
}
const numbers = d => d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g).map(Number)
const commands = d => d.replace(/[^MLCZ]/g, '')
const drawn = (geo, w, h) => {
  const contour = getShapeContour(shape(geo, { w, h }))
  return [contour.path, ...contour.decorations.map(line => line.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' '))].join(' ')
}

test('星形、平行四边形、梯形、箭头形、心形、带叉带勾方框、椭圆、胶囊形按旧版画出的路径画：起点、走向、每个数都一样', () => {
  for (const [key, legacy] of Object.entries(legacyPaths)) {
    const [geo, size] = key.split(' '), [w, h] = size.split('x').map(Number), ours = drawn(geo, w, h)
    assert.equal(commands(ours), commands(legacy), `${key} 的笔画顺序`)
    const a = numbers(ours), b = numbers(legacy)
    assert.equal(a.length, b.length, key)
    a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-4, `${key} 第 ${i} 个数 ${value} ≠ ${b[i]}`))
  }
})

// What hits, snaps and bindings use is the drawn curve to within 0.1 units: every point of the
// legacy curve, sampled densely, lies that close to the contour, and the reverse.
const cubicAt = (p0, p1, p2, p3, t) => [0, 1].map(j => {
  const u = 1 - t
  return u ** 3 * p0[j] + 3 * u * u * t * p1[j] + 3 * u * t * t * p2[j] + t ** 3 * p3[j]
})
const curvePoints = d => {
  const values = numbers(d), points = []
  let at = values.slice(0, 2)
  for (let i = 2; i + 6 <= values.length; i += 6) {
    const [c1, c2, end] = [values.slice(i, i + 2), values.slice(i + 2, i + 4), values.slice(i + 4, i + 6)]
    for (let k = 0; k <= 400; k++) points.push(cubicAt(at, c1, c2, end, k / 400))
    at = end
  }
  return points.map(([x, y]) => ({ x, y }))
}
const toSegment = ({ x, y }, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy)
}
test('心形、椭圆的点中和吸附轮廓离画出的曲线不到 0.1 个单位', () => {
  for (const key of ['heart 100x200', 'ellipse 300x80']) {
    const [geo, size] = key.split(' '), [w, h] = size.split('x').map(Number)
    const outline = getShapeContour(shape(geo, { w, h })).outline, curve = curvePoints(legacyPaths[key])
    const away = (point, line) => Math.min(...line.map((a, i) => toSegment(point, a, line[(i + 1) % line.length])))
    assert.ok(Math.max(...curve.map(point => away(point, outline))) < 0.1, `${key} 曲线离轮廓`)
    assert.ok(Math.max(...outline.map(point => away(point, curve))) < 0.1, `${key} 轮廓离曲线`)
  }
})
