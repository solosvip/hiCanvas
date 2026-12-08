import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { connectionView } from '../renderer/connection-view.js'
import { CanvasOverlays, checkedOverlays } from '../renderer/overlays.js'
import { checkedOutline, CanvasOutlines } from '../renderer/outlines.js'
import { createOutlinePainter } from '../renderer/outline-painter.js'
import { createOutlinePaths } from '../renderer/outline-paths.js'
import { getGeoContour } from '../renderer/geo-contours.js'
import { canvasFontFaces } from '../renderer/fonts/manifest.js'
import { prepareTextLayout } from '../renderer/geometry.js'

// What a program fault in the renderer or the content channel carries: which part, and in English what went wrong (#545).
const invalidTokens = { code: 'overlays', detail: /^Outlines need valid colour and width/ }
const missingTokens = { code: 'overlays', detail: /design tokens/ }
const badOutline = { code: 'overlays', detail: /outline needs|group box needs/ }
const badEdgesSwitch = { code: 'overlays', detail: /^The selection outline switch must be/ }

await prepareTextLayout(await Promise.all(canvasFontFaces.map(async face => ({ ...face, bytes: new Uint8Array(await readFile(face.url)) }))))

// Records what is drawn; nothing here knows what it should look like.
globalThis.Path2D = class {
  parts = []; points = []; moves = []; closed = 0
  constructor(d) { this.d = d }
  moveTo(x, y) { this.points.push([x, y]); this.moves.push([x, y]) }
  lineTo(x, y) { this.points.push([x, y]) }
  ellipse(...values) { this.round = values }
  closePath() { this.closed++ }
  addPath(path, matrix) { this.parts.push([path, matrix.e, matrix.f, matrix]) }
}
const tokens = { '--color-overlay-selection': ' blue ', '--spacing-overlay-outline-stroke': '1.5px', '--spacing-overlay-outline-dash': '4px', '--spacing-overlay-outline-period': '8px', '--spacing-overlay-hint-stroke': '2.5px',
  ...Object.fromEntries(['handle-fill', 'point-fill', 'halo', 'anchor'].map(name => [`--color-overlay-${name}`, name])),
  ...Object.fromEntries(Object.entries({ 'corner-size': 8, 'point-radius': 4, 'point-radius-small': 3, 'halo-radius': 12, 'halo-radius-small': 8, 'halo-radius-touch': 20, 'crop-width': 2.667, 'crop-arm': 8, 'crop-bar': 16, 'touch-rotate-offset': 15.75, 'touch-rotate-radius': 4.5, 'touch-bar-width': 4, 'touch-bar-length': 18, 'anchor-stroke': 2, 'anchor-inset': 4, 'anchor-cross': 3, 'anchor-ring': 4 }).map(([name, value]) => [`--spacing-overlay-${name}`, `${value}px`])) }
function fake(values = tokens) {
  const calls = [], context = { setTransform: (...t) => { context.transform = t }, clearRect: (...r) => calls.push(['clear', ...r]), stroke: path => calls.push(['stroke', path, context.transform, context.lineWidth, context.dash || [], context.lineDashOffset, context.from && [...context.from, ...context.to], context.strokeStyle]),
    fillRect: (...r) => calls.push(['fill', ...r, context.transform, context.fillStyle]), setLineDash: dash => { context.dash = dash }, beginPath() {}, moveTo: (x, y) => { context.from = [x, y] }, lineTo: (x, y) => { context.to = [x, y] }, arc: (...a) => { context.round = a }, roundRect: (...a) => { context.round = a }, fill: () => calls.push(['disc', context.round, context.transform, context.fillStyle]) }
  const canvas = { width: 0, height: 0, style: {}, getContext: () => context, ownerDocument: { defaultView: { getComputedStyle: () => ({ getPropertyValue: name => values[name] ?? '' }) } } }
  return { canvas, context, calls, take: () => calls.splice(0) }
}
const size = { w: 800, h: 600, ratio: 1 }, at = (x, y, z = 1) => ({ x, y, z })
const entry = (x, y, w = 100, h = 80) => Object.freeze({ path: new Path2D(), origin: { x, y }, left: x, top: y, right: x + w, bottom: y + h })
const nothing = { entries: [], groups: [], box: null }

test('没有要画的就藏起画布，从没画过的不读令牌；有了才显示，没了就擦掉', () => {
  const f = fake({}), painter = createOutlinePainter(f.canvas)
  painter.resize(size); painter.paint({ view: at(0, 0), ...nothing }); assert.deepEqual(f.take(), []); assert.deepEqual([f.canvas.width, f.canvas.height, f.canvas.style.width, f.canvas.style.height], [800, 600, '800px', '600px'], '大小先定好')
  assert.throws(() => painter.paint({ view: at(0, 0), ...nothing, entries: [entry(0, 0)] }), invalidTokens)
  for (const name of Object.keys(tokens)) {
    const lacking = fake({ ...tokens, [name]: name.startsWith('--color') ? ' ' : '0px' }), other = createOutlinePainter(lacking.canvas)
    other.resize(size)
    assert.throws(() => other.paint({ view: at(0, 0), ...nothing, entries: [entry(0, 0)] }), missingTokens, name)
  }
  const g = fake(), full = createOutlinePainter(g.canvas)
  g.canvas.style.visibility = 'hidden'; full.resize(size); full.paint({ view: at(0, 0), ...nothing, entries: [entry(0, 0)] })
  assert.equal(g.canvas.style.visibility, ''); assert.deepEqual(g.take().map(c => c[0]), ['clear', 'stroke'])
  full.paint({ view: at(0, 0), ...nothing }); assert.equal(g.canvas.style.visibility, 'hidden'); assert.deepEqual(g.take(), [['clear', 0, 0, 800, 600]])
  full.paint({ view: at(1, 0), ...nothing }); assert.deepEqual(g.take(), [])
})

test('所有轮廓合成一条路径只描一次，线宽在任何缩放下都是 1.5 屏幕像素', () => {
  for (const z of [.05, .5, 1, 3, 8]) for (const ratio of [1, 2, 1.5]) {
    const f = fake(), painter = createOutlinePainter(f.canvas), a = entry(10, 20), b = entry(60, 30)
    painter.resize({ w: 800, h: 600, ratio }); painter.paint({ view: at(5, 7, z), entries: [a, b], groups: [], box: null })
    const strokes = f.take().filter(c => c[0] === 'stroke'); assert.equal(strokes.length, 1)
    const [, path, transform, width] = strokes[0]
    assert.deepEqual(path.parts.map(part => part.slice(0, 3)), [[a.path, 0, 0], [b.path, 50, 10]], '从第一个对象的位置量起')
    assert.deepEqual(transform, [z * ratio, 0, -0, z * ratio, 15 * (z * ratio), 27 * (z * ratio)])
    assert.ok(Math.abs(width * transform[0] - 1.5 * ratio) < 1e-9)
    assert.equal(f.context.strokeStyle, 'blue'); assert.equal(f.context.lineJoin, 'round'); assert.equal(f.context.lineCap, 'round')
  }
})

test('视野外的不描；移动画布时只要里面的对象没变，路径不重拼', () => {
  const f = fake(), painter = createOutlinePainter(f.canvas), entries = [entry(0, 0), entry(300, 300), entry(5000, 0), entry(-102, 0), entry(0, 602)]
  painter.resize(size); painter.paint({ view: at(0, 0), entries, groups: [], box: null })
  const first = f.take()[1][1]; assert.deepEqual(first.parts.map(part => part[0]), [entries[0].path, entries[1].path])
  painter.paint({ view: at(-1, 0), entries, groups: [], box: null }); assert.equal(f.take()[1][1], first, '同一批对象，同一条路径')
  // A line half outside the view is still half a line.
  painter.paint({ view: at(1, 0), entries, groups: [], box: null }); assert.deepEqual(f.take()[1][1].parts.map(part => part[0]), [entries[0].path, entries[1].path, entries[3].path])
  painter.paint({ view: at(0, -1), entries, groups: [], box: null }); assert.deepEqual(f.take()[1][1].parts.map(part => part[0]), [entries[0].path, entries[1].path, entries[4].path])
  painter.paint({ view: at(-5000, 5000), entries, groups: [], box: null }); assert.deepEqual(f.take().map(c => c[0]), ['clear'])
  for (const [side, x, y] of [['left', -100.8, 50], ['right', 1600.8, 50], ['top', 50, -80.8], ['bottom', 50, 1200.8]]) for (const [by, seen] of [[0, 1], [1, 0]]) {
    const g = fake(), zoomed = createOutlinePainter(g.canvas), away = side === 'left' || side === 'top' ? -by : by
    zoomed.resize(size); zoomed.paint({ view: at(0, 0, .5), entries: [entry(x + (side === 'left' || side === 'right' ? away * 3 : 0), y + (side === 'top' || side === 'bottom' ? away * 3 : 0))], groups: [], box: null })
    assert.equal(g.take().filter(c => c[0] === 'stroke').length, seen, `${side} ${by ? '之外' : '半条线'}`)
  }
  // Another object in the same place is another path.
  painter.paint({ view: at(0, 0), entries: entries.slice(0, 2), groups: [], box: null }); const same = f.take()[1][1], other = entry(0, 0)
  painter.paint({ view: at(0, 0), entries: [other, entries[1]], groups: [], box: null }); const [, [, path]] = f.take(); assert.notEqual(path, same); assert.equal(path.parts[0][0], other.path)
})

test('什么都没变就不重画；画布大小变了、屏幕换了才重画，一个像素对一个像素', () => {
  const f = fake(), painter = createOutlinePainter(f.canvas), entries = [entry(0, 0)], groups = [], view = at(0, 0)
  painter.paint({ view, entries, groups, box: null }); assert.deepEqual(f.take(), [], '还不知道大小')
  painter.resize({ w: 801, h: 601, ratio: 1.5 }); assert.deepEqual([f.canvas.width, f.canvas.height, f.canvas.style.width, f.canvas.style.height], [1202, 902, `${1202 / 1.5}px`, `${902 / 1.5}px`])
  assert.equal(f.take().length, 2)
  painter.paint({ view, entries, groups, box: null }); painter.resize({ w: 801, h: 601, ratio: 1.5 }); assert.deepEqual(f.take(), [])
  for (const next of [{ w: 800, h: 601, ratio: 1.5 }, { w: 800, h: 600, ratio: 1.5 }, { w: 800, h: 600, ratio: 2 }]) { painter.resize(next); assert.equal(f.take().length, 2, JSON.stringify(next)); assert.deepEqual([f.canvas.width, f.canvas.height], [next.w * next.ratio, next.h * next.ratio].map(Math.ceil)) }
  for (const change of [{ view: at(0, 0) }, { entries: [...entries] }, { groups: [] }, { box: { bounds: { x: 0, y: 0, w: 1, h: 1 }, rotation: 0 } }]) { painter.paint({ view, entries, groups, box: null, ...change }); assert.ok(f.take().length >= 2, Object.keys(change)[0]); painter.paint({ view, entries, groups, box: null }); f.take() }
  // A canvas is only resized when it has to be: that throws away its pixels.
  let resized = 0; Object.defineProperty(f.canvas, 'width', { get: () => 1600, set: () => { resized++ } }); painter.paint({ view: at(1, 1), entries, groups, box: null }); assert.equal(resized, 0)
  painter.resize({ w: 0, h: 600, ratio: 2 }); assert.equal(f.canvas.style.visibility, 'hidden', '没有大小')
})

test('选择框是四条实心边，骑在边上，互不重叠；转过的跟着转，小到只剩线也不翻', () => {
  for (const [z, ratio] of [[1, 1], [.5, 2], [4, 1.5]]) {
    const f = fake(), painter = createOutlinePainter(f.canvas), width = 1.5 / z
    painter.resize({ w: 800, h: 600, ratio }); painter.paint({ view: at(3, 4, z), entries: [], groups: [], box: { bounds: { x: 10, y: 20, w: 160, h: 100 }, rotation: .4 } })
    const bars = f.take().filter(c => c[0] === 'fill'), k = z * ratio
    assert.deepEqual(bars.map(c => c.slice(1, 5)), [[-width / 2, -width / 2, 160 + width, width], [-width / 2, 100 - width / 2, 160 + width, width], [-width / 2, width / 2, width, 100 - width], [160 - width / 2, width / 2, width, 100 - width]])
    assert.deepEqual(bars[0][5], [Math.cos(.4) * k, Math.sin(.4) * k, -Math.sin(.4) * k, Math.cos(.4) * k, 13 * k, 24 * k]); assert.equal(f.context.fillStyle, 'blue')
  }
  const f = fake(), painter = createOutlinePainter(f.canvas)
  painter.resize(size); painter.paint({ view: at(0, 0), entries: [], groups: [], box: { bounds: { x: 0, y: 0, w: 30, h: 1 }, rotation: 0 } })
  assert.ok(f.take().filter(c => c[0] === 'fill').every(c => c[3] >= 0 && c[4] >= 0))
})

test('组的虚线：每边 floor(长/8) 段，段长 4，首尾各半段；线宽和段长都按屏幕算', () => {
  for (const [z, ratio] of [[1, 1], [.5, 1], [2, 2]]) {
    const f = fake(), painter = createOutlinePainter(f.canvas)
    painter.resize({ w: 800, h: 600, ratio }); painter.paint({ view: at(0, 0, z), entries: [], groups: [{ x: 10, y: 20, w: 381, h: 100, rotation: .3 }], box: null })
    const sides = f.take().filter(c => c[0] === 'stroke'); assert.equal(sides.length, 4)
    assert.deepEqual(sides.map(c => c[6]), [[0, 0, 381, 0], [381, 0, 381, 100], [381, 100, 0, 100], [0, 100, 0, 0]])
    for (const [i, side] of sides.entries()) {
      const length = (i % 2 ? 100 : 381) * z, count = Math.floor(length / 8), [dash, gap] = side[4].map(v => v * z)
      assert.ok(Math.abs(dash - 4) < 1e-9 && Math.abs(gap - (length / count - 4)) < 1e-9, `${dash} ${gap}`); assert.ok(Math.abs(side[5] * z - 2) < 1e-9); assert.ok(Math.abs(side[3] * z - 1.5) < 1e-9)
      assert.deepEqual(side[2].slice(4), [10 * z * ratio, 20 * z * ratio]); assert.ok(Math.abs(side[2][1] - Math.sin(.3) * z * ratio) < 1e-12)
    }
    assert.deepEqual(f.context.dash, [], '虚线不留给后面的')
  }
  const f = fake(), painter = createOutlinePainter(f.canvas)
  painter.resize(size); painter.paint({ view: at(0, 0), entries: [], groups: [{ x: 0, y: 0, w: 7, h: 20, rotation: 0 }], box: null }); assert.deepEqual(f.take().filter(c => c[0] === 'stroke').map(c => c[4].length), [0, 2, 0, 2], '短得放不下一段的边画成实线')
  // Outlines, dashes, box: the box lies over everything.
  painter.paint({ view: at(0, 0), entries: [entry(0, 0)], groups: [{ x: 0, y: 0, w: 70, h: 20, rotation: 0 }], box: { bounds: { x: 0, y: 0, w: 9, h: 9 } } }); assert.deepEqual(f.take().map(c => c[0]), ['clear', 'stroke', 'stroke', 'stroke', 'stroke', 'stroke', 'fill', 'fill', 'fill', 'fill'])
})

function createStore(commands) { const store = createCanvasStore(); store.loadStoreSnapshot(executeCanvasCommands(createCanvasSnapshot(), commands).snapshot); return store }
const outline = (ids, more = {}) => checkedOutline({ kind: 'outline', ids, labelIds: [], hoveredId: null, groups: [], ...more })
const geo = (id, x, y, more = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 100, h: 80, dash: 'solid', ...more.props }, ...more.rest })

test('路径相对对象自己的位置；父级和自己的旋转、位移都算进去；外框包住它', () => {
  const store = createStore([{ type: 'create_shape', id: 'shape:f', shapeType: 'frame', x: 1000, y: 500, rotation: Math.PI / 2, props: { w: 400, h: 300, name: '' } }, geo('a', 10, 20, { rest: { parentId: 'shape:f' } }), geo('b', 5e6, 7, { props: { geo: 'ellipse' }, rest: { rotation: Math.PI / 2 } })])
  const [a, b] = createOutlinePaths(store)(outline(['shape:a', 'shape:b'])), round = value => Math.round(value * 1e6) / 1e6
  assert.deepEqual([round(a.origin.x), round(a.origin.y)], [980, 510])
  assert.equal(a.path.moves.length, 1, '一笔连到底')
  assert.deepEqual(a.path.points.map(p => p.map(round)), [[0, 0], [0, 100], [-80, 100], [-80, 0]].map(p => p.map(v => v + 0))); assert.equal(a.path.closed, 1)
  assert.deepEqual([a.left, a.top, a.right, a.bottom].map(round), [900, 510, 980, 610])
  // The ellipse is its own four curves, in its own coordinates, turned as a whole.
  const [[curves, , , turn]] = b.path.parts
  assert.equal(curves.d, getGeoContour({ props: { geo: 'ellipse', w: 100, h: 80 } }).path, '椭圆照画它的曲线描')
  assert.ok(curves.d.match(/-?[\d.]+/g).every(n => Math.abs(n) <= 100), '画板再远，路径里的数也不大')
  assert.deepEqual([turn.a, turn.b, turn.c, turn.d, turn.e, turn.f].map(round), [0, 1, -1, 0, 0, 0], '跟着对象转')
  assert.deepEqual([b.left, b.right, b.top, b.bottom].map(round), [5e6 - 80, 5e6, 7, 107])
})

test('几层父级，各有位移和旋转；父级成环、父级消失都不卡住', () => {
  const store = createStore([{ type: 'create_shape', id: 'shape:o', shapeType: 'frame', x: 100, y: 200, rotation: Math.PI, props: { w: 900, h: 900, name: '' } }, { type: 'create_shape', id: 'shape:i', shapeType: 'frame', x: 30, y: 40, rotation: Math.PI / 2, parentId: 'shape:o', props: { w: 800, h: 800, name: '' } }, geo('a', 5, 7, { rest: { parentId: 'shape:i' } })])
  const [{ origin, left, top, right, bottom }] = createOutlinePaths(store)(outline(['shape:a'])); assert.deepEqual([origin.x, origin.y, left, top, right, bottom].map(Math.round), [77, 155, 77, 55, 157, 155])
  const records = new Map(), read = createOutlinePaths({ get: id => records.get(id) }), record = (id, parentId) => ({ id, parentId, typeName: 'shape', type: 'frame', x: 10, y: 0, rotation: 0, props: { w: 10, h: 10, name: '' } })
  records.set('shape:a', record('shape:a', 'shape:b')); records.set('shape:b', record('shape:b', 'shape:a')); assert.equal(read(outline(['shape:a'])).length, 1)
  records.delete('shape:b'); assert.equal(read(outline(['shape:a']))[0].origin.x, 10, '父级消失')
})

test('线条也有轮廓；对方动了，箭头自己的记录没变也重算；只描文字框的算在内', () => {
  const bind = (terminal, toId) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:r', toId, props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none' }, meta: {} } })
  const store = createStore([geo('a', 0, 0), geo('b', 400, 0), { type: 'create_shape', id: 'shape:l', shapeType: 'line', x: 0, y: 300, props: { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 60 } } } },
    { type: 'create_shape', id: 'shape:r', shapeType: 'arrow', x: 0, y: 0, props: { start: { x: 50, y: 40 }, end: { x: 450, y: 40 }, dash: 'solid', richText: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Lab' }] }] } } }, bind('start', 'shape:a'), bind('end', 'shape:b')])
  const stops = ['shape:l', 'shape:r'].map(id => connectionView(store).subscribe(id, () => {})), read = createOutlinePaths(store)
  try {
    const [line] = read(outline(['shape:l'])); assert.deepEqual([line.right, line.bottom], [160, 360])
    const labels = read(outline([], { labelIds: ['shape:r'] })); assert.equal(labels.length, 1); assert.equal(labels[0].path.closed, 1); assert.ok(labels[0].right - labels[0].left < 100)
    const record = store.get('shape:r'), [before] = read(outline(['shape:r'])); assert.ok(before.right > 380 && before.right < 401, String(before.right)); store.update('shape:b', r => ({ ...r, x: 700 }))
    assert.equal(store.get('shape:r'), record); assert.ok(read(outline(['shape:r']))[0].right > 680)
  } finally { for (const stop of stops) stop() }
})

test('选择框、裁剪框不画在页面元素上，只有裁剪时的原图在；轮廓不占页面元素；框选一像素', () => {
  const bounds = { x: 0, y: 0, w: 60, h: 40 }, show = (...items) => renderToStaticMarkup(h(CanvasOverlays, { camera: atom('camera', at(0, 0, 2)), overlays: atom('items', checkedOverlays(items)) }))
  assert.doesNotMatch(show({ kind: 'selection', bounds }), /data-overlay-stroke/); assert.equal((show({ kind: 'outline', ids: ['shape:a'], groups: [{ ...bounds, rotation: 0 }] }).match(/<div/g) || []).length, 1)
  const crop = show({ kind: 'crop', id: 'shape:a', bounds: { ...bounds, x: 5, y: 6 }, rotation: .5, handles: [{ id: 'top_left', kind: 'resize', corner: true, x: 0, y: 0 }], image: { src: 'data:image/png;base64,AA', x: 0, y: 0, w: 60, h: 40 } }), marquee = show({ kind: 'marquee', bounds })
  assert.match(crop, /<div data-overlay-kind="crop" data-overlay-id="shape:a" style="[^"]*width:60px;height:40px;transform:translate3d\(5px,6px,0\) rotate\(0\.5rad\)"><img [^>]*width="60" height="40"[^>]*\/><\/div>/); assert.doesNotMatch(crop, /data-overlay-stroke|background-color/)
  assert.match(marquee, /data-overlay-stroke="top" style="[^"]*height:var\(--spacing-overlay-brush-stroke\);[^"]*background-color:var\(--color-overlay-brush-stroke\);transform:scaleY\(0\.5\)/); assert.match(marquee, /data-overlay-kind="marquee" style="[^"]*width:60px;height:40px;[^"]*background-color:var\(--color-overlay-brush-fill\)"/)
})

test('只有自己、父级或走线变了的对象才重算；取消选择的不留着', () => {
  const store = createStore([{ type: 'create_shape', id: 'shape:f', shapeType: 'frame', x: 0, y: 0, props: { w: 400, h: 300, name: '' } }, geo('kid', 10, 20, { rest: { parentId: 'shape:f' } }), geo('b', 600, 0), { type: 'create_shape', id: 'shape:l', shapeType: 'arrow', x: 0, y: 400, props: { start: { x: 0, y: 0 }, end: { x: 200, y: 0 }, dash: 'solid' } }])
  const stop = connectionView(store).subscribe('shape:l', () => {}), read = createOutlinePaths(store), ids = ['shape:kid', 'shape:b', 'shape:l'], first = read(outline(ids)); assert.equal(first.length, 3)
  const again = read(outline(ids)); assert.ok(again.every((value, i) => value === first[i]))
  store.update('shape:f', r => ({ ...r, x: 50 })); const moved = read(outline(ids)); assert.deepEqual(moved.map((value, i) => value === first[i]), [false, true, true]); assert.equal(moved[0].origin.x, 60)
  store.update('shape:b', r => ({ ...r, props: { ...r.props, w: 120 } })); assert.deepEqual(read(outline(ids)).map((value, i) => value === moved[i]), [true, false, true])
  store.update('shape:l', r => ({ ...r, props: { ...r.props, end: { x: 300, y: 0 } } })); assert.equal(read(outline(ids))[2].right, 300)
  const label = read(outline([], { labelIds: ['shape:l'] })); assert.deepEqual(label, [], '没有文字就没有文字框')
  assert.notEqual(read(outline(ids))[0], moved[0], '取消选择时丢掉'); const kept = read(outline(ids)); read(null); assert.notEqual(read(outline(ids))[0], kept[0])
  assert.deepEqual(read(outline(['shape:none'])), []); assert.equal(read(outline(['shape:kid'], { hoveredId: 'shape:kid' })).length, 1, '又选中又悬停只有一条'); assert.equal(read(outline(['shape:kid'], { hoveredId: 'shape:b' })).length, 2); stop()
})

test('描边描述：列表原样用，不合规的拒绝；几千个编号只查一次', () => {
  const ids = Object.freeze(['shape:a', 'shape:b']), item = checkedOutline({ kind: 'outline', ids, labelIds: ids, hoveredId: 'shape:c', groups: [{ x: 1, y: 2, w: 3, h: 4, rotation: 5, extra: 6 }] })
  assert.equal(item.ids, ids); assert.equal(item.labelIds, ids); assert.deepEqual(item, { kind: 'outline', ids, labelIds: ids, hoveredId: 'shape:c', groups: [{ x: 1, y: 2, w: 3, h: 4, rotation: 5 }] }); assert.ok([item, item.groups, item.groups[0]].every(Object.isFrozen))
  const loose = ['shape:a'], copy = checkedOutline({ kind: 'outline', ids: loose }); loose.push(7); assert.deepEqual(copy, { kind: 'outline', ids: ['shape:a'], labelIds: [], hoveredId: null, groups: [] })
  let reads = 0; const counted = Object.freeze(new Proxy(['shape:a'], { get: (target, key) => { if (key === '0') reads++; return target[key] } })); checkedOutline({ kind: 'outline', ids: counted }); const once = reads; checkedOutline({ kind: 'outline', ids: counted }); assert.ok(once > 0); assert.equal(reads, once)
  const badGroups = [{ x: 0, y: 0, w: -1, h: 1, rotation: 0 }, { x: 0, y: 0, w: 1, h: -1, rotation: 0 }, { x: 0, y: NaN, w: 1, h: 1, rotation: 0 }]
  badGroups.push({ x: 0, y: 0, w: 1, h: 1 })
  const bads = [{ ids: 'shape:a' }, { ids: [1] }, { labelIds: [null] }, { hoveredId: 3 }, { groups: {} }, { groups: [null] }]
  bads.push(...badGroups.map(group => ({ groups: [group] })))
  for (const bad of bads) assert.throws(() => checkedOutline({ kind: 'outline', ids: [], ...bad }), badOutline, JSON.stringify(bad))
  const bounds = { x: 0, y: 0, w: 1, h: 1 }; assert.equal(checkedOverlays([{ kind: 'outline', ids }])[0].ids, ids)
  assert.equal(checkedOverlays([{ kind: 'selection', bounds, edges: false }])[0].edges, false)
  assert.ok(!('edges' in checkedOverlays([{ kind: 'selection', bounds, edges: true }])[0]))
  assert.throws(() => checkedOverlays([{ kind: 'selection', bounds, edges: 1 }]), badEdgesSwitch)
})

test('画布不接指针、不给读屏、没画之前藏着', () => {
  const html = renderToStaticMarkup(h(CanvasOutlines, { scene: { store: createCanvasStore() }, camera: atom('camera', at(0, 0)), overlays: atom('overlays', []) }))
  assert.match(html, /^<canvas data-canvas-outlines="" aria-hidden="true" style="[^"]*pointer-events:none;visibility:hidden"><\/canvas>$/)
})
