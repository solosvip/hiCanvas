import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { b64Vecs } from '@tldraw/tlschema'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { createConnectionContext } from '../renderer/connection-records.js'
import { getGeoContour } from '../renderer/geo-contours.js'
import { getHandDrawnContour } from '../renderer/hand-drawn.js'
import { getStrokeGeometry } from '../renderer/stroke-geometry.js'
import { canvasFontFaces } from '../renderer/fonts/manifest.js'
import { getConnectionGeometry, prepareTextLayout } from '../renderer/geometry.js'
import { getLabelOutline, getShapeOutline } from '../renderer/shape-outline.js'

await prepareTextLayout(await Promise.all(canvasFontFaces.map(async face => ({ ...face, bytes: new Uint8Array(await readFile(face.url)) }))))

const word = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
function make(type, props = {}, rest) {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', id: 'shape:a', shapeType: type, x: 0, y: 0, props, ...rest }]).snapshot
  return snapshot.store['shape:a']
}
const raw = (type, props) => ({ id: 'shape:a', typeName: 'shape', type, parentId: 'page:page', index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {}, props })
const connection = (type, props) => { const shape = make(type, props); return [shape, getConnectionGeometry(shape, createConnectionContext([shape]))] }
const box = (w, h) => [{ points: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], closed: true }]
const geos = ['rectangle', 'triangle', 'diamond', 'pentagon', 'hexagon', 'octagon', 'star', 'rhombus', 'rhombus-2', 'oval', 'trapezoid', 'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down', 'x-box', 'check-box', 'heart', 'cloud']

test('图形的轮廓就是画它的那份外形，虚线和点线也是整条；曲线图形照画它的曲线描', () => {
  for (const geo of [...geos, 'ellipse']) for (const dash of ['solid', 'dashed', 'dotted']) {
    const shape = make('geo', { geo, w: 160, h: 100, dash }), contour = getGeoContour(shape.props), [line, ...marks] = getShapeOutline(shape)
    assert.equal(line.points, contour.outline, `${geo} 不另算一份`); assert.equal(line.closed, true)
    assert.equal(line.d, contour.continuous ? contour.path : undefined, `${geo} 的曲线`)
    assert.deepEqual(marks, contour.decorations.map(points => ({ points, closed: false })), geo)
    assert.equal(marks.length > 0, ['x-box', 'check-box'].includes(geo), geo)
  }
})

test('手绘图形跟着圆角走，不跟着抖动走', () => {
  for (const geo of ['rectangle', 'x-box', 'ellipse', 'heart']) {
    const shape = make('geo', { geo, w: 160, h: 100, dash: 'draw' }), drawn = getHandDrawnContour(shape), [line, ...marks] = getShapeOutline(shape)
    assert.equal(line.points, drawn.center, geo)
    assert.equal(line.closed, true)
    assert.equal(line.d, drawn.centerPath, geo)
    assert.deepEqual(marks.map(mark => mark.points), drawn.marks, geo); assert.ok(marks.every(mark => !mark.closed))
    assert.deepEqual(marks.map(mark => mark.d), drawn.markPaths, geo)
    assert.equal(marks.length, geo === 'x-box' ? 2 : 0)
  }
  for (const geo of ['x-box', 'check-box']) {
    const { props } = make('geo', { geo, w: 160, h: 100, dash: 'draw' }), { marks } = getHandDrawnContour({ type: 'geo', props })
    // A hand-drawn cross stops 0.62 pen widths (m: 3.5) short of each corner.
    const inset = geo === 'x-box' ? .62 * 3.5 : 0, inward = (value, side) => value + (value < side / 2 ? inset : -inset)
    for (const [i, line] of getGeoContour(props).decorations.entries()) for (const end of [0, -1]) {
      assert.deepEqual([marks[i].at(end).x, marks[i].at(end).y], [inward(line.at(end).x, 160), inward(line.at(end).y, 100)], `${geo} 的记号两头不圆`)
    }
  }
  const { center } = getHandDrawnContour(make('geo', { geo: 'rectangle', w: 160, h: 100, dash: 'draw' }))
  for (const p of center) {
    const beside = [p.x, 160 - p.x, p.y, 100 - p.y].map(Math.abs).sort((a, b) => a - b)
    assert.ok(beside[0] < 1e-9 || beside[0] < 12 && beside[1] < 12, `(${p.x},${p.y}) 在边上或圆角里`)
  }
  assert.ok(center.some(p => Math.abs(p.x) < 1e-9 && p.y > 20 && p.y < 80), '边是直的')
})

test('文字、便签、图片、视频、画框、书签、嵌入是外框；圆形裁剪是椭圆；没有大小就没有线', () => {
  const card = { w: 120, h: 90, url: 'https://example.invalid/', assetId: null }, media = { ...card, playing: false, crop: null, flipX: false, flipY: false, altText: '' }
  assert.deepEqual(getShapeOutline(make('frame', { w: 120, h: 90, name: 'F' })), box(120, 90))
  assert.deepEqual(getShapeOutline(raw('image', media)), box(120, 90))
  assert.deepEqual(getShapeOutline(raw('image', { ...media, crop: { topLeft: { x: .1, y: .1 }, bottomRight: { x: .9, y: .9 } } })), box(120, 90))
  assert.deepEqual(getShapeOutline(raw('image', { ...media, crop: { topLeft: { x: 0, y: 0 }, bottomRight: { x: 1, y: 1 }, isCircle: true } })), [{ ellipse: { x: 60, y: 45, rx: 60, ry: 45 } }])
  for (const type of ['video', 'bookmark', 'embed']) assert.deepEqual(getShapeOutline(raw(type, media)), box(120, 90), type)
  assert.deepEqual(getShapeOutline(make('note')), box(200, 200))
  const text = make('text', { richText: word('Text'), size: 'xl' }), [outline] = getShapeOutline(text)
  assert.ok(outline.closed && outline.points[2].x > 20 && outline.points[2].y > 20)
  assert.deepEqual(getShapeOutline(raw('image', { ...media, w: 0 })), []); assert.deepEqual(getShapeOutline(raw('frame', { w: 10, h: 0, name: '' })), [])
  assert.deepEqual(getShapeOutline({ ...raw('group', {}) }), [], '组没有自己的轮廓'); assert.deepEqual(getShapeOutline(raw('unknown', {})), [])
})

test('笔迹、荧光笔走中线；闭合的接上；只有一个点的是墨点的边', () => {
  const stroke = (type, points, extra) => raw(type, { size: 'm', dash: 'draw', fill: 'none', isPen: false, isClosed: false, scale: 1, scaleX: 1, scaleY: 1, segments: [{ type: 'free', path: b64Vecs.encodePoints(points.map(p => ({ z: .5, ...p }))) }], ...extra })
  const points = [{ x: 0, y: 0 }, { x: 40, y: 30 }, { x: 90, y: 0 }]
  for (const type of ['draw', 'highlight']) for (const dash of ['draw', 'solid', 'dashed', 'dotted']) {
    const shape = stroke(type, points, { dash }), geometry = getStrokeGeometry(shape), outline = getShapeOutline(shape)
    assert.deepEqual(outline, [{ points: geometry.center, closed: false, d: geometry.centerPath }], `${type} ${dash}`)
    assert.ok(geometry.centerPath.startsWith('M0,0 Q'), '悬停线是旧版的中线曲线（#378）')
    assert.ok(geometry.center.length > 2 && Math.hypot(geometry.center.at(-1).x - 90, geometry.center.at(-1).y) < 1)
  }
  const shut = stroke('draw', [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 80 }, { x: 0, y: 1 }], { isClosed: true })
  assert.equal(getShapeOutline(shut)[0].closed, true); assert.equal(getShapeOutline(shut).length, 1)
  const dot = stroke('draw', [{ x: 3, y: 4 }]), dots = getShapeOutline(dot), { outlines } = getStrokeGeometry(dot)
  assert.deepEqual(dots, outlines.map(points => ({ points, closed: true }))); assert.ok(dots.length === 1 && dots[0].points.length > 6)
  assert.deepEqual(getShapeOutline(stroke('draw', points, { segments: [] })), [])
})

test('线条走中线，箭头画身和头：身在闭合的头和文字框前停下，开口的头不挡', () => {
  const [line, path] = connection('line', { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 60 } } })
  assert.deepEqual(getShapeOutline(line, path), [{ points: path.path.points, closed: false, d: path.path.d }])
  const arrow = props => connection('arrow', { start: { x: 0, y: 0 }, end: { x: 300, y: 0 }, bend: 0, dash: 'solid', size: 'l', arrowheadStart: 'none', arrowheadEnd: 'none', ...props })
  const [bare, bareGeometry] = arrow({})
  assert.deepEqual(getShapeOutline(bare, bareGeometry), [{ points: bareGeometry.path.points, closed: false, d: bareGeometry.path.d }])
  for (const head of ['triangle', 'square', 'dot', 'diamond', 'inverted']) {
    const [shape, geometry] = arrow({ arrowheadEnd: head }), [body, outline, ...more] = getShapeOutline(shape, geometry)
    assert.deepEqual(more, []); assert.equal(outline.closed, true, head); assert.equal(outline.points, geometry.heads[0].points)
    const end = body.points.at(-1).x, from = Math.min(...geometry.heads[0].points.map(p => p.x))
    assert.ok(end < 300 && Math.abs(end - from) < .5, `${head} 身停在头的边上：${end}，头从 ${from} 开始`)
  }
  for (const head of ['arrow', 'bar']) {
    const [shape, geometry] = arrow({ arrowheadEnd: head }), [body, outline] = getShapeOutline(shape, geometry)
    assert.deepEqual(body.points, geometry.path.points, head); assert.equal(outline.closed, false, head)
  }
  // The label's box cuts the body in two; it is 4.25 larger all round, times the scale.
  for (const [scale, padding] of [[1, 4.25], [2, 8.5]]) {
    const [shape, geometry] = arrow({ richText: word('Lab'), scale }), lines = getShapeOutline(shape, geometry), label = lines.at(-1), b = geometry.label.bounds
    assert.equal(lines.length, 3); assert.equal(label.closed, true)
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} 应为 ${expected}`), xs = label.points.map(p => p.x), ys = label.points.map(p => p.y)
    near(Math.min(...xs), b.x - padding); near(Math.max(...xs), b.x + b.w + padding); near(Math.min(...ys), b.y - padding); near(Math.max(...ys), b.y + b.h + padding)
    near(lines[0].points.at(-1).x, b.x - padding); near(lines[1].points[0].x, b.x + b.w + padding); near(lines[0].points[0].x, 0); near(lines[1].points.at(-1).x, 300)
    // As round as the stroke is wide.
    near(Math.max(...label.points.filter(p => Math.abs(p.y - Math.min(...ys)) < 1e-9).map(p => p.x)), b.x + b.w + padding - geometry.width)
    assert.deepEqual(getLabelOutline(shape, geometry), [label])
  }
  assert.deepEqual(getLabelOutline(bare, bareGeometry), []); assert.deepEqual(getShapeOutline(bare, null), []); assert.deepEqual(getLabelOutline(bare, null), [])
})

test('一段直线上有几处要断开：按先后断；和某条边平行、从旁边经过的不断', () => {
  const square = (x, y) => [{ x, y }, { x: x + 20, y }, { x: x + 20, y: y + 20 }, { x, y: y + 20 }], at = (x, y = 0) => ({ x, y })
  const cut = (points, regions) => getShapeOutline(raw('arrow', { scale: 1 }), { path: { points }, heads: regions.map(points => ({ points, closed: true })), label: null, width: 2 }).filter(line => !line.closed).map(line => line.points)
  const far = square(80, -10), near = square(0, -10)
  assert.deepEqual(cut([at(0), at(200)], [far, near]), [[at(20), at(80)], [at(100), at(200)]]); assert.deepEqual(cut([at(0), at(200)], [near, far]), [[at(20), at(80)], [at(100), at(200)]])
  assert.deepEqual(cut([at(0), at(90), at(90, 60)], [far, [...square(80, 20)].reverse()]), [[at(0), at(80)], [at(90, 10), at(90, 20)], [at(90, 40), at(90, 60)]], '转弯在里面，边的方向不同')
  for (const y of [-11, 11]) assert.deepEqual(cut([at(0, y), at(200, y)], [far]), [[at(0, y), at(200, y)]], '上下擦过')
  for (const x of [79, 101]) assert.deepEqual(cut([at(x, -50), at(x, 50)], [far]), [[at(x, -50), at(x, 50)]], '左右擦过')
})

test('箭头文字框的角是圆的，图形没有大小就没有线', () => {
  const [shape, geometry] = connection('arrow', { start: { x: 0, y: 0 }, end: { x: 300, y: 0 }, bend: 0, dash: 'solid', size: 'xl', richText: word('Lab') }), [{ points }] = getLabelOutline(shape, geometry)
  const right = Math.max(...points.map(p => p.x)), bottom = Math.max(...points.map(p => p.y)), r = geometry.width
  const corner = points.filter(p => p.x > right - r - 1e-9 && p.y > bottom - r - 1e-9); assert.ok(corner.length >= 9, `${corner.length} 个点`)
  for (const p of corner) assert.ok(Math.abs(Math.hypot(p.x - right + r, p.y - bottom + r) - r) < 1e-9)
  for (const size of [{ w: 0, h: 80 }, { w: 80, h: 0 }]) for (const dash of ['solid', 'draw']) assert.ok(getShapeOutline(raw('geo', { geo: 'rectangle', size: 'm', scale: 1, growY: 0, dash, fill: 'none', ...size })).every(line => line.points || line.ellipse), JSON.stringify(size))
})

test('弯箭头和折线箭头的身同样被切开，不漏也不重', () => {
  for (const props of [{ bend: 80 }, { kind: 'elbow', end: { x: 300, y: 160 } }]) {
    const [shape, geometry] = connection('arrow', { start: { x: 0, y: 0 }, end: { x: 300, y: 0 }, dash: 'solid', size: 'm', arrowheadStart: 'triangle', arrowheadEnd: 'diamond', richText: word('Lab'), ...props })
    const lines = getShapeOutline(shape, geometry), bodies = lines.filter(line => !line.closed), b = geometry.label.bounds
    const length = points => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)
    assert.equal(bodies.length, 2); assert.equal(lines.filter(line => line.closed).length, 3)
    const inside = p => p.x > b.x - 4.2 && p.x < b.x + b.w + 4.2 && p.y > b.y - 4.2 && p.y < b.y + b.h + 4.2
    assert.ok(bodies.every(({ points }) => points.every(p => !inside(p))), '没有一段在文字框里')
    const kept = bodies.reduce((sum, { points }) => sum + length(points), 0), all = length(geometry.path.points)
    assert.ok(kept < all && kept > all - b.w - b.h - 80, `${kept} / ${all}`)
  }
})
