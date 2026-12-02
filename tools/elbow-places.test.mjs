import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { name } from './words-fixture.mjs'
import { createConnectionContext, getConnectionGeometry } from '../renderer/geometry.js'
import { edgePoints, landing } from '../engine/interaction/landing.js'

// Where on an object an elbow's end goes, and what is shown of it. Every expectation
// was read from the isolated legacy editor with native input, 2026-12-01 (L03-L17).
const create = (id, shapeType, x, y, props = {}, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...extra })
const geo = (id, x, y, w, h, props, extra) => create(id, 'geo', x, y, { w, h, dash: 'solid', fill: 'solid', size: 'm', ...props }, extra)
const B = geo('b', 400, 200, 200, 160), C = geo('c', 700, 200, 100, 100), hollow = { fill: 'none' }
const lined = (id, x, y, dx, dy) => create(id, 'line', x, y, { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: dx, y: dy } } })
const arrow = (props, x = 200, y = 620, w = 40, h = 0) => create('x', 'arrow', x, y, { dash: 'solid', size: 'm', kind: 'elbow', bend: 0, start: { x: 0, y: 0 }, end: { x: w, y: h }, ...props })
const bind = (terminal, to, x, y, props) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:x', toId: `shape:${to}`, meta: {}, props: { terminal, normalizedAnchor: { x, y }, isPrecise: true, isExact: false, snap: 'none', ...props } } })
const round = value => Math.round(value * 100) / 100 + 0
const look = binding => { if (!binding) return '-'; const { normalizedAnchor: { x, y }, isPrecise, isExact, snap } = binding.props; return `${name(binding.toId)} ${round(x)},${round(y)}${isPrecise ? ' precise' : ''}${isExact ? ' exact' : ''} ${snap}` }
const recordsOf = f => f.session.store.allRecords(), endOf = (f, terminal) => look(recordsOf(f).find(record => record.typeName === 'binding' && record.props.terminal === terminal))
const L = 'b 0,0.5 precise edge-point', R = 'b 1,0.5 precise edge-point', T = 'b 0.5,0 precise edge-point', D = 'b 0.5,1 precise edge-point', O = 'b 0.5,0.5 precise center'
// Points as [x, y]; with the place it is at and what kind of place that is.
const shown = places => places && `${places.points.map(({ x, y }) => `${round(x)},${round(y)}`).join(' ')}${places.at ? ` | ${round(places.at.x)},${round(places.at.y)}${places.edge ? ' edge' : ''}` : ''}`
const around = (at = '') => `500,200 500,360 400,280 600,280${at && ` | ${at}`}`

// One end of the arrow held, slowly or long enough on it that the place counts.
async function drag(commands, run, { terminal = 'end', z = 1, enter, ...options } = {}) {
  const f = await creationFixture({ commands, ...options }), state = () => f.interaction.state.get()
  let time = 1e5
  const at = (x, y) => [300 + (x - 300) * z, 200 + (y - 200) * z]
  const input = (type, x, y, extra) => f.pointer(type, ...at(x, y), { time: time += 40, ...extra })
  const frames = ms => { for (let left = ms; left > 0; left -= 20) f.interaction.dispatch({ type: 'frame', time: time += 20 }) }
  try {
    f.interaction.setTool('select'); f.interaction.select('all'); for (let i = 0; i < 6 && state().selectedIds.join() !== 'shape:x'; i++) f.interaction.select('next')
    assert.deepEqual(state().selectedIds, ['shape:x']); f.interaction.setCamera({ x: 300 / z - 300, y: 200 / z - 200, z })
    const tip = state().overlays.find(item => item.kind === 'connection').handles.find(handle => handle.id === terminal)
    input('move', tip.x, tip.y, { buttons: 0 }); input('down', tip.x, tip.y)
    if (enter) { input('move', ...enter); frames(400) }
    const go = (x, y, extra) => { input('move', x, y, extra); return endOf(f, terminal) }
    await run({ ...f, go, input, frames, state, tip, read: () => endOf(f, terminal), other: () => endOf(f, terminal === 'end' ? 'start' : 'end'), shown: () => shown(state().bindingPlaces), hint: () => state().overlays.find(item => item.kind === 'hints') || null })
  } finally { f.close() }
}
const rows = (commands, enter, list, options) => drag(commands, ({ go }) => { for (const [x, y, expected, extra] of list) assert.equal(go(x, y, extra), expected, `${x},${y}`) }, { enter, ...options })

test('落在哪：正中间、中线两侧、接点、边上，各按短边的 15%，有最小最大；再远是指针所在的地方', () => {
  for (const [w, h] of [[200, 160], [100, 100], [300, 60], [60, 300], [40, 40], [400, 400], [40, 800]]) for (const z of [.5, 1, 2, 4]) {
    const box = { x: 10, y: 20, w, h }, target = { bounds: box, open: false, lines: [[{ x: 10, y: 20 }, { x: 10 + w, y: 20 }, { x: 10 + w, y: 20 + h }, { x: 10, y: 20 + h }]] }, centre = { x: 10 + w / 2, y: 20 + h / 2 }
    const reach = most => Math.min(Math.max(Math.min(w, h) * .15, 4), most) / z, spot = (x, y, options) => landing(target, { x, y }, { exact: false, zoom: z, elbow: true, ...options }), is = (x, y, snap, anchor, why) => { const found = spot(x, y); assert.deepEqual([found.snap, round(found.anchor.x), round(found.anchor.y)], [snap, ...anchor], `${w}x${h} z${z} ${why}`) }
    const r = reach(24), band = reach(16), e = .01 / z, tall = h * z >= 32, wide = w * z >= 32
    for (const [x, y] of [[1, 0], [0, -1], [.6, .8], [-.8, -.6]]) { is(centre.x + x * (r - e), centre.y + y * (r - e), 'center', [.5, .5], '正中间'); assert.notEqual(spot(centre.x + x * (r + e), centre.y + y * (r + e)).snap, 'center', '出了正中间') }
    // Beside an axis: on the sides there are points at.
    const far = { x: w / 2 - reach(20) - 4 / z, y: h / 2 - reach(20) - 4 / z }
    if (far.y > r && far.y > band) for (const s of [-1, 1]) { const y = centre.y + s * far.y; if (tall) is(centre.x + (band - e), y, 'edge-point', [.5, s < 0 ? 0 : 1], '竖中线旁'); assert.notEqual(spot(centre.x - (band + e), y).snap, 'edge-point', '竖中线旁外') }
    if (far.x > r && far.x > band) for (const s of [-1, 1]) { const x = centre.x + s * far.x; if (wide) is(x, centre.y - (band - e), 'edge-point', [s < 0 ? 0 : 1, .5], '横中线旁'); assert.notEqual(spot(x, centre.y + (band + e)).snap, 'edge-point', '横中线旁外') }
    // The edge, from both sides, away from the points.
    const edge = reach(20), y = 20 + h * .25
    if (h * .25 > band + r) { if (w / 2 - edge > band) is(10 + edge - e, y, 'edge', [0, .25], '边里面'); is(10 - (edge - e), y, 'edge', [0, .25], '边外面'); is(10 - (edge + e), y, 'none', [round(-(edge + e) / w), .25], '再外面') }
    if (h * .25 > band + r && w / 2 - edge > r + band) is(10 + edge + e, y, 'none', [round((edge + e) / w), .25], '再里面')
    assert.deepEqual(edgePoints(target, z).map(({ axis, after }) => axis + after), [...tall ? ['yfalse', 'ytrue'] : [], ...wide ? ['xfalse', 'xtrue'] : []])
    const exact = spot(centre.x, centre.y, { exact: true }); assert.deepEqual([exact.snap, exact.anchor], ['none', { x: .5, y: .5 }], 'Option')
  }
  // As far as that is too far (L03).
  const tie = landing({ bounds: { x: 400, y: 200, w: 200, h: 160 }, open: false, lines: [[{ x: 400, y: 200 }, { x: 600, y: 200 }, { x: 600, y: 360 }, { x: 400, y: 360 }]] }, { x: 420, y: 264 }, { exact: false, zoom: 1, elbow: true }); assert.deepEqual([tie.snap, tie.anchor], ['none', { x: .1, y: .4 }], '正好 16')
  // Seen small, two of the points are near at once (L17).
  const seen = (size, z, list) => { for (const [x, y, snap, anchor] of list) { const found = landing({ bounds: { x: 0, y: 0, w: size, h: size }, open: false, lines: [[{ x: 0, y: 0 }, { x: size, y: 0 }, { x: size, y: size }, { x: 0, y: size }]] }, { x: x / z, y: y / z }, { exact: false, zoom: z, elbow: true }); assert.deepEqual([found.snap, round(found.anchor.x), round(found.anchor.y)], [snap, ...anchor], `${size} z${z} ${x},${y}`) } }
  seen(400, .1, [[2, 2, 'edge-point', [.5, 0]], [3, 2, 'edge-point', [.5, 0]], [2, 3, 'edge-point', [0, .5]], [4, 2, 'edge-point', [.5, 0]], [2, 4, 'edge-point', [0, .5]], [8, 2, 'center', [.5, .5]], [38, 3, 'edge-point', [1, .5]], [3, 38, 'edge-point', [.5, 1]], [38, 37, 'edge-point', [1, .5]]])
  seen(800, .05, [[2, 2, 'edge-point', [.5, 0]], [2, 3, 'edge-point', [0, .5]], [10, 4, 'center', [.5, .5]]]); seen(400, .0625, [[2, 2, 'center', [.5, .5]]])
  seen(5, 8, [[20, 20, 'center', [.5, .5]], [24, 20, 'edge-point', [1, .5]], [20, 4, 'edge-point', [.5, 0]], [4, 20, 'edge-point', [0, .5]], [3, 3, 'edge', [.08, 0]], [20, 37, 'edge-point', [.5, 1]]])
  // An outline the axes cross more than once has its points farthest out, or on one side only (L17, a pen line like a C).
  const c = { bounds: { x: 20, y: 0, w: 140, h: 160 }, open: false, lines: [[[20, 0], [160, 0], [160, 30], [50, 30], [50, 130], [160, 130], [160, 160], [20, 160]].map(([x, y]) => ({ x, y }))] }
  assert.deepEqual(edgePoints(c, 1).map(({ axis, after, point }) => [axis, after, point.x, point.y]), [['y', false, 90, 0], ['y', true, 90, 160], ['x', false, 20, 80]])
  for (const [x, y, snap, at] of [[45, 80, 'edge-point', [20, 80]], [33, 80, 'edge-point', [20, 80]], [90, 26, 'edge-point', [90, 0]], [90, 145, 'edge-point', [90, 160]], [40, 40, 'edge', [50, 40]], [130, 80, 'none', [130, 80]]]) { const found = landing(c, { x, y }, { exact: false, zoom: 1, elbow: true }); assert.deepEqual([found.snap, found.point.x, found.point.y], [snap, ...at], `C ${x},${y}`) }
  const mirrored = edgePoints({ ...c, lines: [c.lines[0].map(({ x, y }) => ({ x: 180 - x, y: 160 - y }))] }, 1); assert.deepEqual(mirrored.map(({ axis, after, point }) => [axis, after, point.x, point.y]), [['y', false, 90, 0], ['y', true, 90, 160], ['x', true, 160, 80]])
  // A marker's ring has an edge inside as well: the nearer one, whichever comes first.
  const box = (from, till) => [[from, from], [till, from], [till, till], [from, till]].map(([x, y]) => ({ x, y })), ring = [box(0, 100), box(30, 70)]
  for (const lines of [ring, [...ring].reverse()]) for (const [x, y, at] of [[27, 31, [30, 31]], [3, 31, [0, 31]]]) { const found = landing({ bounds: { x: 0, y: 0, w: 100, h: 100 }, open: false, lines }, { x, y }, { exact: false, zoom: 1, elbow: true }); assert.deepEqual([found.snap, found.point.x, found.point.y], ['edge', ...at]) }
  assert.deepEqual(edgePoints({ bounds: { x: 0, y: 0, w: 100, h: 100 }, open: true, lines: [[{ x: 0, y: 0 }, { x: 100, y: 100 }]] }, 1), [], '线条没有接点')
  // Beside the band but near the point; farther the edge takes it.
  const target = { bounds: { x: 0, y: 0, w: 400, h: 400 }, open: false, lines: [[{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }]] }, spot = (x, y) => landing(target, { x, y }, { exact: false, zoom: 1, elbow: true })
  assert.equal(spot(13, 220).snap, 'edge-point'); assert.equal(spot(14, 220).snap, 'edge'); assert.equal(spot(0, 223.9).snap, 'edge-point'); assert.equal(spot(0, 224.1).snap, 'edge'); assert.equal(spot(-13, 220).snap, 'edge-point')
  // Between two axes the nearer one, up and down if they are equally near; seen from all four sides.
  const square = { bounds: { x: 0, y: 0, w: 100, h: 100 }, open: false, lines: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]] }
  const letters = []; for (let a = -14; a <= 14; a += 2) { let row = ''; for (let b = -14; b <= 14; b += 2) { const { snap, anchor: { x, y } } = landing(square, { x: 50 + b, y: 50 + a }, { exact: false, zoom: 1, elbow: true }); row += snap === 'center' ? 'o' : snap === 'edge-point' ? x < .1 ? 'L' : x > .9 ? 'R' : y < .1 ? 'T' : 'B' : '.' } letters.push(row) }
  assert.deepEqual(letters, ['TTTTToooooTTTTT', 'LTToooooooooTTR', 'LLoooooooooooRR', 'LoooooooooooooR', 'LoooooooooooooR', 'ooooooooooooooo', 'ooooooooooooooo', 'ooooooooooooooo', 'ooooooooooooooo', 'ooooooooooooooo', 'LoooooooooooooR', 'LoooooooooooooR', 'LLoooooooooooRR', 'LBBoooooooooBBR', 'BBBBBoooooBBBBB'])
})

test('不足 32 像素的那两侧没有接点：离它的中线近也不吸，连到边上', async () => {
  const size = (w, h, list) => rows([geo('b', 400, 200, w, h), arrow()], [400 + w * .3, 200 + h * .3], list.map(([x, y, value]) => [x, y, `b ${value}`]))
  await size(31, 120, [[402, 260, '0,0.5 precise edge'], [415.5, 202, '0.5,0 precise edge-point'], [415.5, 318, '0.5,1 precise edge-point'], [409.3, 260, '0.3,0.5 precise none'], [415.5, 236, '0.5,0 precise edge-point'], [407.75, 230, '0.25,0.25 precise none']])
  await size(32, 120, [[402, 260, '0,0.5 precise edge-point'], [430, 260, '1,0.5 precise edge-point'], [409.6, 260, '0,0.5 precise edge-point'], [408, 230, '0.25,0.25 precise none']])
  await size(120, 31, [[402, 215.5, '0,0.5 precise edge-point'], [460, 202, '0.5,0 precise edge'], [436, 215.5, '0,0.5 precise edge-point'], [460, 209.3, '0.5,0.3 precise none']])
  await size(31, 31, [[402, 215.5, '0,0.5 precise edge'], [409.3, 215.5, '0.3,0.5 precise none']])
  await rows([geo('b', 400, 200, 300, 60), arrow({}, 100, 1320, 120)], [490, 218], [[406, 215, 'b 0,0.5 precise edge-point'], [534, 215, 'b 0,0.5 precise edge-point'], [536, 215, 'b 0.45,0 precise edge'], [542, 215, 'b 0.5,0.5 precise center']], { z: .5 })
})

test('接点在外框中线和轮廓相交的地方，跟着对象转；笔直的、空心的、组里的、画框、便签、图片都一样', async () => {
  const on = (list, enter, ...points) => rows([...list, arrow()], enter, points)
  await on([geo('b', 400, 200, 200, 160, { geo: 'ellipse' })], [450, 250], [470, 280, L], [530, 280, R], [500, 250, T], [500, 310, D], [440, 260, 'b 0.2,0.38 precise none'], [425, 220, 'b 0.14,0.15 precise edge'])
  await on([geo('b', 400, 200, 200, 160, { geo: 'diamond' })], [480, 260], [470, 280, L], [500, 310, D], [440, 260, 'b 0.17,0.33 precise edge'])
  await on([geo('b', 400, 200, 200, 160, { geo: 'triangle' })], [500, 300], [470, 280, 'b 0.25,0.5 precise edge-point'], [530, 280, 'b 0.75,0.5 precise edge-point'], [500, 250, T], [500, 310, D])
  await on([geo('b', 400, 200, 200, 160, hollow)], [450, 230], [430, 284, L], [450, 206, 'b 0.25,0 precise edge'], [500, 340, D], [450, 240, 'b 0.25,0.25 precise none'])
  // Turned with the object: up, for it, is where its own top is.
  const turned = geo('b', 400, 200, 200, 160, {}, { rotation: Math.PI / 6 }), cos = Math.cos(Math.PI / 6), sin = .5, at = (x, y) => [400 + x * cos - y * sin, 200 + x * sin + y * cos]
  await on([turned], at(60, 50), [...at(30, 84), L], [...at(104, 40), T], [...at(50, 6), 'b 0.25,0 precise edge'], [...at(100, 80), O], [...at(-6, 40), 'b 0,0.25 precise edge'])
  await drag([turned, arrow()], ({ go, shown }) => { go(...at(30, 84)); assert.equal(shown(), [[100, 0], [100, 160], [0, 80], [200, 80]].map(point => at(...point).map(round).join()).join(' ') + ` | ${at(0, 80).map(round)}`) }, { enter: at(60, 50) })
  await on([create('f', 'frame', 300, 100, { w: 400, h: 400, name: 'f' }), geo('b', 100, 100, 200, 160, {}, { parentId: 'shape:f' })], [460, 250], [430, 284, L], [404, 240, 'b 0,0.25 precise edge'])
  await on([B, C, { type: 'group_shapes', ids: ['shape:b', 'shape:c'], groupId: 'shape:g' }], [460, 250], [430, 284, L], [650, 250, '-'])
  await on([create('b', 'frame', 400, 200, { w: 200, h: 160, name: 'f' })], [460, 250], [430, 284, L], [404, 240, 'b 0,0.25 precise edge'], [395, 206, 'b 0,0.04 precise edge'])
  await on([create('b', 'note', 400, 200)], [460, 250], [500, 206, T], [500, 300, O], [404, 240, 'b 0,0.2 precise edge'])
  await on([create('b', 'image', 400, 200, { w: 200, h: 160 })], [460, 250], [430, 284, L], [404, 240, 'b 0,0.25 precise edge'])
})

test('外面 8 个画布单位以内也连：斜角按距离，任何缩放都是画布单位；盖在上面的先要；直箭头没有这一圈', async () => {
  for (const props of [{}, hollow]) await rows([geo('b', 400, 200, 200, 160, props), arrow()], [460, 250], [[404, 240, 'b 0,0.25 precise edge'], [392, 240, 'b 0,0.25 precise edge'], [391.9, 240, '-'], [450, 197, 'b 0.5,0.5 center']])
  const corners = [[394.4, 194.4, true], [394.2, 194.2, false], [605.6, 365.6, true], [605.8, 365.8, false]]
  for (const z of [.5, 1, 4]) for (const [x, y, on] of [...corners, [392.1, 240, true], [391.8, 240, false]]) await drag([B, arrow({}, 300 - 40 / z, 200 + 300 / z, 20 / z)], ({ go }) => assert.equal(go(x, y) !== '-', on, `z${z} ${x},${y}`), { z })
  await drag([B, arrow({ kind: 'arc' })], ({ go }) => { assert.equal(go(398, 240), '-'); assert.notEqual(go(402, 240), '-') })
  // Above another: the ring around it comes first, beneath it the other.
  const U = geo('u', 300, 100, 400, 400)
  for (const props of [{}, hollow]) await drag([U, geo('b', 400, 200, 200, 160, props), arrow()], ({ go, frames, read }) => { for (const [x, y, id] of [[404, 240, 'b'], [393, 240, 'b'], [391, 240, 'u'], [450, 193, 'b'], [450, 191, 'u'], [394.5, 194.5, 'b'], [394, 194, 'u']]) { go(x, y); frames(400); assert.equal(read()[0], id, `${x},${y}`) } })
  // A frame is found there at any zoom, whatever its title needs.
  for (const z of [1, 8]) await drag([create('b', 'frame', 400, 200, { w: 200, h: 160, name: 'f' }), arrow({}, 300 - 40 / z, 200 + 300 / z, 20 / z)], ({ go }) => { assert.equal(go(392.1, 240)[0], 'b', `画框 z${z}`); assert.equal(go(391.9, 240), '-') }, { z, measureFrameTitle: text => text.length * 7 + 12 })
  const right = geo('c', 604, 200, 100, 160)
  await drag([B, right, arrow()], ({ go }) => { assert.equal(go(595, 240)[0], 'b'); assert.equal(go(596, 240)[0], 'c'); assert.equal(go(601, 240)[0], 'c') }); await drag([right, B, arrow()], ({ go }) => { assert.equal(go(596, 240)[0], 'b'); assert.equal(go(601, 240)[0], 'b') })
  // Where the pointer is, also outside.
  await rows([geo('b', 400, 200, 20, 200), arrow()], [406, 250], [[396.5, 240, 'b 0,0.2 precise edge'], [395, 240, 'b -0.25,0.2 precise none'], [425, 240, 'b 1.25,0.2 precise none']])
  await rows([B, arrow()], [460, 250], [[394, 240, 'b -0.03,0.25 precise exact none', { altKey: true }], [404, 280, 'b 0.02,0.5 precise exact none', { altKey: true }], [404, 280, L, { shiftKey: false }]])
})

test('两头在同一个接点上：终点横向多 0.05；线条一律是最近的地方', async () => {
  const from = (x, y, snap) => [B, arrow(), bind('start', 'b', x, y, { snap })]
  for (const [bound, list] of [[from(0, .5, 'edge-point'), [[404, 280, 'b 0.05,0.5 precise edge-point'], [430, 284, 'b 0.05,0.5 precise edge-point'], [480, 280, O], [560, 280, R], [500, 240, T], [450, 203, 'b 0.25,0 precise edge'], [450, 230, 'b 0.25,0.19 precise none'], [394, 280, 'b 0.05,0.5 precise edge-point'], [410, 340, 'b 0,0.88 precise edge']]], [from(.5, 0, 'edge-point'), [[500, 204, 'b 0.55,0 precise edge-point'], [430, 284, L]]], [from(1, .5, 'edge-point'), [[596, 280, 'b 1.05,0.5 precise edge-point'], [430, 284, L]]], [from(.5, .5, 'center'), [[480, 280, 'b 0.55,0.5 precise center'], [430, 284, L]]], [from(0, .25, 'edge'), [[404, 280, L], [404, 230, 'b 0,0.19 precise edge']]]]) await rows(bound, [460, 250], list)
  await rows([lined('b', 400, 280, 160, 0), arrow()], [440, 280], [[480, 276, 'b 0.5,0 precise edge'], [402, 284, 'b 0.01,0 precise edge'], [480, 271, '-'], [470, 276, 'b 0.44,0 precise edge']])
})

test('看得见的：按住、拖着一头时四个接点，吸住的多一圈；边上只有一圈；按 Option、Command，直箭头，松开都没有', async () => {
  await drag([B, C, arrow()], ({ go, shown, hint, frames, input, read }) => {
    assert.equal(hint(), null); go(300, 420); assert.equal(hint(), null)
    go(430, 230); assert.equal(read(), 'b 0.5,0.5 center'); assert.equal(shown(), around(), '还没算'); go(431, 284); assert.equal(shown(), around(), '还没算，在接点旁'); frames(400); assert.equal(shown(), around('400,280'), '算了')
    assert.deepEqual(hint().places, { points: [{ x: 500, y: 200 }, { x: 500, y: 360 }, { x: 400, y: 280 }, { x: 600, y: 280 }], at: { x: 400, y: 280 }, edge: false }); assert.equal(hint().targetId, 'shape:b')
    for (const [x, y, at] of [[450, 240, ''], [450, 206, '450,200 edge'], [402, 203, '400,203 edge'], [394, 240, '400,240 edge'], [500, 280, ''], [480, 284, ''], [560, 284, '600,280']]) { go(x, y); assert.equal(shown(), around(at), `${x},${y}`) }
    go(430, 284, { altKey: true }); assert.equal(shown(), null, 'Option'); assert.equal(hint().targetId, 'shape:b'); go(430, 284); assert.equal(shown(), around('400,280')); go(430, 284, { shiftKey: false }); for (const extra of [{ ctrlKey: true }, { metaKey: true }]) { go(430, 284, extra); assert.equal(shown(), null); assert.equal(hint()?.targetId ?? null, null) }
    go(720, 220); assert.equal(shown(), '750,200 750,300 700,250 800,250'); go(300, 420); assert.equal(hint()?.places ?? null, null)
    input('up', 300, 420)
  })
  await drag([B, arrow()], async ({ go, frames, input, state, hint }) => { go(430, 284); frames(400); assert.ok(state().bindingPlaces); await input('up', 430, 284); assert.equal(state().bindingPlaces, null); assert.equal(hint()?.targetId ?? null, null) })
  await drag([B, arrow()], ({ go, frames, pointer, key, state }) => { go(430, 284); frames(400); assert.ok(state().bindingPlaces); key('Escape', { time: 1e6 }); assert.equal(state().bindingPlaces, null) })
  for (const [z, x, y, at] of [[.5, 430, 256, '400,280'], [.5, 450, 244, ''], [2, 430, 274, '400,280'], [2, 430, 270, '']]) await drag([B, arrow({}, 320, 320)], ({ go, shown }) => { go(x, y); assert.equal(shown(), around(at), `缩放 ${z} ${x},${y}`) }, { z, enter: [450, 240] })
  await drag([B, arrow({ kind: 'arc' })], ({ go, frames, shown, read }) => { go(430, 284); frames(400); assert.equal(read(), 'b 0.15,0.53 precise none'); assert.equal(shown(), null) })
  await drag([lined('b', 400, 280, 160, 0), arrow()], ({ go, shown }) => { go(480, 276); assert.equal(shown(), ' | 480,280 edge') })
  await drag([lined('b', 400, 280, 160, 0), arrow({ kind: 'arc' })], ({ go, shown }) => { go(480, 276); assert.equal(shown(), null) })
  // Pressed on an end that is held already, before it moves; the start as well; and not the middle.
  for (const [terminal, x, at] of [['end', 0, '400,280'], ['start', 1, '600,280']]) await drag([B, arrow({}, terminal === 'end' ? 100 : 900, 280, terminal === 'end' ? 100 : -100), bind(terminal, 'b', x, .5, { snap: 'edge-point', isExact: true })], ({ shown, state, go, tip }) => { assert.equal(state().mode, 'pointing'); assert.equal(shown(), around(at), terminal); go(tip.x + 2, tip.y); assert.equal(shown(), around(at)); go(tip.x + 8, tip.y); assert.equal(shown(), around(at)) }, { terminal })
  await drag([B, arrow({}, 100, 280, 100), bind('end', 'b', 0, .5, { snap: 'edge-point', isExact: true })], async ({ state, key, pointer, tip }) => {
    key('Escape', { time: 2e5 }); pointer('up', tip.x, tip.y, { time: 2e5 }); pointer('move', tip.x, tip.y, { time: 2e5, buttons: 0 }); pointer('down', tip.x, tip.y, { time: 3e5, altKey: true }); assert.equal(state().mode, 'pointing'); assert.equal(state().bindingTargetId, null, '按着 Option 按下是复制整条（N21）'); assert.equal(state().bindingPlaces, null, '按着 Option 按下')
  })
  // What is pressed and not held on to anything says nothing before it is dragged; what is, whether the place counts or not.
  for (const [x, y] of [[430, 230], [396, 280], [430, 284]]) await drag([B, arrow({}, x - 300, y, 300)], ({ state, shown, go, hint }) => { assert.equal(state().mode, 'pointing'); assert.equal(hint(), null, '没连着'); go(x + 2, y); assert.equal(hint(), null); go(x + 8, y); assert.notEqual(shown(), null) })
  for (const kind of ['arc', 'elbow']) await drag([B, arrow({ kind }, 100, 280, 100), bind('end', 'b', .5, .5, { isPrecise: false, snap: 'center' })], ({ shown, state, tip }) => { assert.deepEqual([round(tip.x), round(tip.y)], [500, 280]); assert.equal(state().bindingTargetId, 'shape:b'); assert.equal(shown(), kind === 'elbow' ? around() : null) })
  await drag([B, arrow({}, 100, 280, 100), bind('end', 'b', 0, .25, { snap: 'edge', isExact: true, isPrecise: false })], ({ shown, tip }) => { assert.deepEqual([round(tip.x), round(tip.y)], [500, 280]); assert.equal(shown(), around()) })
  // Under something else it is still that one.
  await drag([B, arrow({}, 100, 280, 100), bind('end', 'b', .25, .5, { isExact: true }), geo('o', 430, 260, 60, 40)], ({ state, shown }) => { assert.equal(state().bindingTargetId, 'shape:b'); assert.equal(shown(), around('400,280')) })
  // Both ends on one object: the place counts however fast it comes.
  await drag([B, arrow(), bind('start', 'b', .25, .25)], ({ go, input, shown }) => { input('move', 300, 284); go(402, 284); assert.equal(shown(), around('400,280')) })
  // Which sides are too short is what is seen of them, at every step of it.
  const thin = geo('b', 400, 200, 40, 160); for (const [z, expected] of [[.5, '420,200 420,360'], [1, '420,200 420,360 400,280 440,280']]) {
    await drag([thin, arrow({}, 300 - 40 / z, 200 + 300 / z, 20 / z)], ({ go, shown }) => { go(410, 250); assert.equal(shown(), expected, `拖动 z${z}`) }, { z })
    await drag([thin, arrow({}, 420 - 100 / z, 360, 100 / z), bind('end', 'b', .5, 1, { snap: 'edge-point', isExact: true })], ({ shown }) => assert.equal(shown(), `${expected} | 420,360`, `按住 z${z}`), { z })
  }
  const small = geo('b', 400, 200, 31, 120); await drag([small, arrow()], ({ go, shown }) => { go(410, 230); assert.equal(shown(), '415.5,200 415.5,320') }); await drag([geo('b', 400, 200, 20, 20), arrow()], ({ go, shown, hint }) => { go(410, 205); assert.equal(shown(), ''); assert.deepEqual(hint().places, { points: [], at: null, edge: false }) })
  const f = await creationFixture({ commands: [B, arrow({}, 100, 280, 100), bind('end', 'b', 0, .5, { snap: 'edge-point' })] })
  try { f.interaction.select('all'); f.interaction.select('next'); f.interaction.select('next'); const { overlays } = f.interaction.state.get(), middle = overlays.find(item => item.kind === 'connection')?.handles.find(handle => handle.kind === 'elbow'); if (middle) { f.pointer('down', middle.x, middle.y); f.pointer('move', middle.x + 20, middle.y); assert.equal(f.interaction.state.get().bindingPlaces, null) } } finally { f.close() }
})

test('箭头工具：折角的停上去就有四个接点，待满 0.6 秒才有那一圈，离开、按键、换工具都没有；直的没有', async () => {
  const f = await creationFixture({ commands: [B, C] }), state = () => f.interaction.state.get(), places = () => shown(state().bindingPlaces), hover = (x, y, time, extra) => f.pointer('move', x, y, { time, buttons: 0, ...extra })
  try {
    f.interaction.setTool('arrow'); hover(430, 284, 1000); assert.equal(places(), null, '直的'); assert.equal(state().needsFrame, false)
    f.interaction.setTool('select'); await f.interaction.setStyles({ arrowKind: 'elbow' }); f.interaction.setTool('arrow')
    hover(300, 420, 2000); assert.equal(places(), null); hover(430, 284, 2010); assert.equal(places(), around()); assert.equal(state().needsFrame, true); const before = state().bindingPlaces
    f.interaction.dispatch({ type: 'frame', time: 2609 }); assert.equal(state().bindingPlaces, before, '没到时候不重算'); f.interaction.dispatch({ type: 'frame', time: 2610 }); assert.equal(places(), around('400,280'), '待满'); f.interaction.dispatch({ type: 'frame', time: 2630 }); assert.equal(state().needsFrame, false, '不再要下一帧')
    hover(396, 280, 2640); assert.equal(places(), around('400,280'), '外面一点'); hover(450, 206, 2650); assert.equal(places(), around('450,200 edge')); hover(450, 240, 2660); assert.equal(places(), around())
    f.key('Alt', { time: 2670, altKey: true }); assert.equal(places(), null, 'Option'); f.key('Alt', { time: 2680 }, 'key_up'); assert.equal(places(), around())
    f.key('Meta', { time: 2690, metaKey: true }); assert.equal(state().bindingTargetId, null); f.key('Meta', { time: 2700 }, 'key_up'); assert.equal(places(), around())
    hover(720, 220, 2800); assert.equal(places(), '750,200 750,300 700,250 800,250'); hover(391, 280, 2900); assert.equal(places(), null); f.interaction.dispatch({ type: 'frame', time: 2920 }); assert.equal(state().needsFrame, false)
    hover(430, 284, 3000); f.interaction.dispatch({ type: 'pointer_leave', time: 3100 }); assert.equal(places(), null); f.interaction.dispatch({ type: 'frame', time: 3120 }); assert.equal(state().needsFrame, false); f.interaction.dispatch({ type: 'frame', time: 4000 }); assert.equal(places(), null, '离开以后不再出来')
    // While the board is moved by hand nothing more comes up.
    hover(430, 284, 4100); f.key(' ', { time: 4110 }); f.pointer('down', 430, 284, { time: 4120 }); assert.notEqual(state().mode, 'idle'); f.interaction.dispatch({ type: 'frame', time: 4900 }); assert.notEqual(places(), around('400,280'), '移画板时'); await f.pointer('up', 430, 284, { time: 4910 }); f.key(' ', { time: 4920 }, 'key_up')
    // What moves under a resting pointer.
    hover(300, 420, 4930); hover(430, 284, 4940); f.interaction.dispatch({ type: 'frame', time: 5540 }); assert.equal(places(), around('400,280')); await f.remote([{ type: 'update', id: 'shape:b', changes: { x: 410 } }]); assert.equal(places(), '510,200 510,360 410,280 610,280 | 410,280'); await f.remote([{ type: 'update', id: 'shape:b', changes: { x: 400 } }])
    // Pressed, dragged, let go.
    f.pointer('down', 430, 284, { time: 5600 }); assert.equal(places(), around('400,280'), '按下'); f.pointer('move', 440, 284, { time: 5640 }); assert.equal(places(), around('400,280'), '拖动'); assert.equal(endOf(f, 'start'), L); assert.equal(endOf(f, 'end'), 'b 0.05,0.5 precise edge-point')
    f.pointer('move', 300, 284, { time: 5680 }); assert.equal(places(), null); await f.pointer('up', 300, 284, { time: 5700 }); assert.equal(places(), null); assert.equal(f.commits.length, 1)
    assert.equal(recordsOf(f).find(record => record.type === 'arrow' && record.typeName === 'shape').props.kind, 'elbow'); await f.session.undo(); assert.equal(recordsOf(f).filter(record => record.typeName === 'binding').length, 0)
    f.interaction.setTool('arrow'); hover(430, 284, 5800); f.interaction.setTool('select'); assert.equal(places(), null, '换工具'); f.interaction.setTool('arrow'); f.interaction.dispatch({ type: 'pointer_move', time: 5900, point: { x: 430, y: 284 }, pointerId: 2, pointerType: 'touch', button: 0, buttons: 0, pressure: .5 }); assert.equal(places(), null, '手指')
    // Pressed at once: as if it counted, until it is dragged.
    f.key('Escape', { time: 6000 })
    for (const [i, [x, y, at]] of [[430, 284, '400,280'], [450, 240, ''], [500, 280, ''], [404, 230, '400,230 edge'], [396, 230, '400,230 edge'], [450, 204, '450,200 edge']].entries()) { const t = 6010 + i * 10; f.interaction.setTool('arrow'); hover(300, 420, t); hover(x, y, t + 1); assert.equal(places(), around()); f.pointer('down', x, y, { time: t + 2 }); assert.equal(places(), around(at), `按下 ${x},${y}`); f.pointer('move', x + 2, y, { time: t + 3 }); assert.equal(places(), around(at)); f.key('Meta', { time: t + 4, metaKey: true }); assert.equal(state().bindingTargetId, null); f.key('Escape', { time: t + 5 }); assert.equal(places(), null); f.pointer('up', x, y, { time: t + 5 }) }
    f.interaction.setTool('arrow'); hover(300, 420, 6090); f.pointer('down', 430, 284, { time: 6091, altKey: true }); assert.equal(state().bindingTargetId, 'shape:b'); assert.equal(places(), null, '按着 Option 按下'); f.key('Escape', { time: 6092 }); f.pointer('up', 430, 284, { time: 6092 })
    // Pressed a little outside of it, rested on or not: that is on it, too.
    f.interaction.setTool('arrow')
    hover(394, 280, 6100); f.pointer('down', 394, 280, { time: 6800 }); assert.equal(places(), around('400,280'), '外面按下'); f.pointer('move', 300, 420, { time: 6840 }); assert.equal(endOf(f, 'start'), L); f.key('Escape', { time: 6860 })
    f.interaction.setTool('arrow'); f.interaction.setCamera({ x: 0, y: 0, z: .15 }); hover(450 * .15, 280 * .15, 7000); assert.equal(places(), '', '画面上不到 32 像素')
    // A line has its place at once.
    await f.remote([lined('l', 700, 500, 160, 0), lined('m', 900, 500, 100, 80)]); f.interaction.setCamera({ x: 0, y: 0, z: 1 }); hover(780, 496, 8000); assert.equal(places(), ' | 780,500 edge', '工具在线条上'); hover(950, 536, 8010); assert.equal(places().startsWith(' | '), true, '斜线没有接点')
  } finally { f.close() }
})

test('吸住接点以后：对象移动、改大小，箭头还从那一边接；一次保存、一次撤销', async () => {
  await drag([B, arrow({}, 100, 320, 40)], async ({ go, input, commits, session, read, current, remote }) => {
    go(404, 284); await input('up', 404, 284); assert.equal(read(), L); assert.equal(commits.length, 1)
    const tips = () => { const { store } = current(), g = getConnectionGeometry(store['shape:x'], createConnectionContext(current())), { x, y } = store['shape:x'], p = g.path.points; return [p.at(-1).x + x, p.at(-1).y + y, p.at(-2).x + x < p.at(-1).x + x].map(value => typeof value === 'number' ? round(value) : value) }
    const before = tips(); assert.ok(before[0] < 400 && before[0] > 380 && before[2], `${before}`); assert.equal(before[1], 280)
    await remote([{ type: 'update', id: 'shape:b', changes: { x: 460, y: 240 } }]); assert.deepEqual(tips(), [round(before[0] + 60), 320, true])
    await remote([{ type: 'update', id: 'shape:b', changes: { x: 400, y: 200, props: { w: 300, h: 300 } } }]); assert.deepEqual(tips(), [before[0], 350, true])
    await session.undo(); assert.equal(read(), '-')
  }, { enter: [430, 230] })
})
