import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createConnectionContext, getConnectionGeometry } from '../renderer/geometry.js'
import { getShapeOutline } from '../renderer/shape-outline.js'
import { flattenCubic, segmentDistance } from '../renderer/connection-path.js'

// What the legacy editor draws for an unbound arrow from (0, 0) to (length, 0), read 2026-12-04
// from its SVG (isolated legacy, synthetic arrows; #377). The body as written; each head as its
// points (legacy writes those in full).
const legacy = [
  [200, 40, 'm', 'arrow', 'M 0 0 C 56 53.3333 144 53.3333 200 0',
    [[189.71180982607729, 2.098366732770972], [200, 0], [196.67314381007446, 9.959017415968008]]],
  [200, 100, 'm', 'arrow', 'M 0 0 C 0 55.2285 44.7715 100 100 100 C 155.2285 100 200 55.2285 200 0',
    [[194.27984364477115, 8.805101434494375], [200, 0], [204.7653633475565, 9.356351434494385]]],
  [200, -150, 'l', 'arrow',
    'M 0 0 C -18.8802 -45.3124 -4.9327 -97.657 33.9909 -127.5673 C 72.9146 -157.4776 127.0854 -157.4776 166.0091 -127.5673 '
    + 'C 204.9327 -97.657 218.8802 -45.3124 200 0',
    [[211.2603284456026, -9.909843757454135], [200, 0], [197.04798778131138, -14.706652367575467]]],
  [60, 25, 'xl', 'arrow', 'M 0 0 C 2.655 14.482 15.2766 25 30 25 C 44.7234 25 57.345 14.482 60 0',
    [[45.86045511989078, 9.350427034475047], [60, 0], [61.02793490803357, 16.920418581362306]]],
  [30, -12, 'm', 'arrow', 'M 0 0 C 1.5785 -7.0156 7.809 -12 15 -12 C 22.191 -12 28.4215 -7.0156 30 0',
    [[30.24063740272807, -8.295824232393842], [30, 0], [22.935924170780428, -4.356310220060136]]],
  [20, 8, 'm', 'none', 'M 0 0 C 1.0523 4.6771 5.206 8 10 8 C 14.794 8 18.9477 4.6771 20 0', []],
  [1000, -7.9, 'm', 'none', 'M 0 0 L 1000 0', []],
  [60, 5, 'm', 'arrow', 'M 0 0 L 60 0', [[50.906733260263394, -5.249999999999999], [60, 0], [50.906733260263394, 5.249999999999999]]],
  [60, 0, 'xl', 'square', 'M 0 0 L 60 0', [[60, -5.1], [49.8, -5.1], [49.8, 5.1], [60, 5.1]]],
  [30, 0, 'xl', 'inverted', 'M 0 0 L 30 0', [[30, -5], [20, 0], [30, 5]]],
  [20, 0, 'm', 'bar', 'M 0 0 L 20 0', [[20, -2], [20, 2]]],
  [200, 40, 'm', 'square', 'M 0 0 C 56 53.3333 144 53.3333 200 0',
    [[197.0414330568012, -3.340776540358746], [190.3598799760837, 2.5763573460388534],
      [196.2770138624813, 9.257910426756347], [202.9585669431988, 3.340776540358746]]],
  [200, 40, 'm', 'diamond', 'M 0 0 C 56 53.3333 144 53.3333 200 0',
    [[191.66252089605905, 7.383609699283153], [199.5230652976711, 7.860544401612046], [200, 0], [192.13945559838794, -0.47693470232889235]]],
]
const arrow = (length, bend, size, head, more = {}) => ({
  id: 'shape:a', typeName: 'shape', type: 'arrow', parentId: 'page:page', index: 'a1',
  x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {},
  props: {
    start: { x: 0, y: 0 }, end: { x: length, y: 0 }, bend, size, arrowheadStart: 'none', arrowheadEnd: head,
    fill: 'none', dash: 'solid', color: 'black', labelColor: 'black', font: 'draw', labelPosition: .5, scale: 1,
    kind: 'arc', elbowMidPoint: .5, richText: { type: 'doc', content: [{ type: 'paragraph' }] }, ...more,
  },
})
const geometryOf = shape => getConnectionGeometry(shape, createConnectionContext([shape]))
const numbers = d => d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g).map(Number)

test('弯箭头和旧版画得一样：弯度不到 8 是直的；弧是每段不超过四分之一圈的三次曲线，写四位小数', () => {
  for (const [length, bend, size, head, body] of legacy) {
    const what = `${length} 弯 ${bend} ${size} ${head}`, { path } = geometryOf(arrow(length, bend, size, head))
    assert.equal(path.d.replace(/[^MLC]/g, ''), body.replace(/[^MLC]/g, ''), what)
    assert.deepEqual(numbers(path.d), numbers(body), what)
  }
})

test('箭头长是箭身的五分之一，不短于笔宽、不长于三倍笔宽；对准以箭尖为圆心、箭头长为半径的圆和箭身的交点', () => {
  for (const [length, bend, size, head, , points] of legacy) {
    if (head === 'none') continue
    const what = `${length} 弯 ${bend} ${size} ${head}`, [mine] = geometryOf(arrow(length, bend, size, head)).heads
    assert.equal(mine.points.length, points.length, what)
    for (const p of mine.points) assert.ok(Math.min(...points.map(([x, y]) => Math.hypot(p.x - x, p.y - y))) < 1e-6, `${what}：(${p.x}, ${p.y})`)
  }
})

test('弯箭头的蓝线是画它的曲线：没有东西挡着就是整条；停在实心箭头前时是同一条曲线上截下的一段', () => {
  const open = arrow(200, 40, 'm', 'arrow'), [body] = getShapeOutline(open, geometryOf(open))
  assert.equal(body.d, geometryOf(open).path.d)
  const closed = arrow(200, 40, 'm', 'triangle', { arrowheadStart: 'triangle' }), geometry = geometryOf(closed)
  const [cut] = getShapeOutline(closed, geometry)
  const curve = [{ x: 0, y: 0 }]
  flattenCubic({ x: 0, y: 0 }, { x: 56, y: 53.3333 }, { x: 144, y: 53.3333 }, { x: 200, y: 0 }, curve, .001)
  const run = numbers(cut.d), drawn = [{ x: run[0], y: run[1] }]
  for (let i = 2; i < run.length; i += 6) {
    const [bx, by, cx, cy, x, y] = run.slice(i, i + 6)
    flattenCubic(drawn.at(-1), { x: bx, y: by }, { x: cx, y: cy }, { x, y }, drawn, .001)
  }
  const gap = p => Math.min(...curve.slice(1).map((q, i) => segmentDistance(p, curve[i], q)))
  assert.ok(drawn.every(p => gap(p) < .002), '截下的一段贴着整条曲线')
  // A triangle head is [corner, corner, tip]: its base is the first two points.
  for (const [head, at] of [[geometry.heads[0], drawn[0]], [geometry.heads[1], drawn.at(-1)]]) {
    assert.ok(segmentDistance(at, ...head.points.slice(0, 2)) < .05, `停在箭头的底边上：(${at.x}, ${at.y})`)
  }
})
