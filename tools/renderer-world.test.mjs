import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { createScene } from '../renderer/scene.js'
import { FRAMES, LOOKS, SKIP, createJudge, watchMoves } from '../renderer/keep-up.js'
import { paintBands } from '../renderer/paint-bands.js'
import { ThemeProvider } from '../renderer/theme.js'
import { CanvasWorld, carried, isHeavy, manyShapes, reaches, standing } from '../renderer/world.js'

// The store coalesces its notifications into frames.
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
// Where a point of the board shows: the world's own transform, then the carrier's over it.
const shown = (p, drawn, now, ratio) => {
  const [x, y, scale] = (carried(drawn, now, ratio) ?? 'translate(0px, 0px) scale(1)').match(/-?[\d.]+(?:e-?\d+)?/g).map(Number)
  return [x + scale * drawn.z * (p[0] + drawn.x), y + scale * drawn.z * (p[1] + drawn.y)]
}
const belongs = (p, { x, y, z }) => [z * (p[0] + x), z * (p[1] + y)]

test('大画板移动时：托着的画面和按新视角重画的落在同一处（#727）', () => {
  const drawn = { x: 120.5, y: -40.25, z: .8 }
  for (const now of [{ x: 300, y: 12, z: 1.1 }, { x: -80.3, y: 9.7, z: .55 }, { x: 120.5, y: -40.25, z: 1.2 }]) {
    for (const p of [[0, 0], [1234, -567], [-3000, 4000]]) shown(p, drawn, now).forEach((value, i) => assert.ok(Math.abs(value - belongs(p, now)[i]) < 1e-6))
  }
})

test('大画板只平移不缩放时，画面落在整个屏幕像素上，字不发糊，偏差不到半个像素（#727）', () => {
  const drawn = { x: 0, y: 0, z: .37 }, now = { x: 33.3, y: -71.9, z: .37 }
  for (const ratio of [1, 2]) {
    const [x, y, scale] = carried(drawn, now, ratio).match(/-?[\d.]+/g).map(Number)
    assert.equal(scale, 1)
    for (const value of [x, y]) assert.ok(Number.isInteger(value * ratio))
    shown([500, 500], drawn, now, ratio).forEach((value, i) => assert.ok(Math.abs(value - belongs([500, 500], now)[i]) <= .5 / ratio + 1e-9))
  }
  assert.equal(carried(now, { ...now }), null, '没动就不挪')
})

test('放大或缩小超过一半就当场重画，不拿糊的画面硬撑（#727）', () => {
  const at = z => ({ x: 0, y: 0, z })
  assert.ok(reaches(at(1), at(1.5)) && reaches(at(1.5), at(1)))
  assert.ok(!reaches(at(1), at(1.51)) && !reaches(at(1.51), at(1)))
})

const board = count => new Map([['page:page', Array.from({ length: count - 1 }, (_, i) => `shape:${i}`)], ['shape:0', ['shape:inside']]])
const world = (count, camera) => {
  // The real scene of an empty board, told it has that many: what is looked at is only how the world is placed.
  const scene = createScene(createCanvasStore())
  const many = { ...scene, children: atom('children', board(count)), ids: () => [] }
  try {
    return renderToStaticMarkup(h(CanvasWorld, { camera: atom('camera', camera), scene: many }))
  } finally { scene.dispose() }
}

test('元素不多的画板照旧直接画，不单独成层；元素多的才托着走（#727）', () => {
  assert.equal(isHeavy(board(manyShapes)), false)
  assert.equal(isHeavy(board(manyShapes + 1)), true, '画框里的元素也算')
  const camera = { x: 5, y: 6, z: 2 }, light = world(manyShapes, camera), heavy = world(manyShapes + 1, camera)
  for (const html of [light, heavy]) assert.match(html, /data-renderer-world="" style="[^"]*transform:scale\(2\) translate\(5px, 6px\)"/)
  assert.doesNotMatch(light, /will-change|transform:none/)
  assert.match(heavy, /data-renderer-carrier="" style="[^"]*will-change:transform;transform:none"/)
})

// A page as `paintBands` reads it: `tree` gives each parent its children in paint order; a name's first letter
// says what it is (v video, e embed, f frame, anything else a picture). A box is shown with what is inside it.
const kinds = { v: 'video', e: 'embed', f: 'frame' }
const cut = tree => paintBands(parent => tree[parent] || [], id => ['video', 'embed'].includes(kinds[id[0]]), 'page')
const keys = bands => bands.map(band => band.bands ? { [band.key]: keys(band.bands) } : band.key)

test('画板按会单独成层的东西切成段：它下面、它自己、它上面各画各的，画框里的也切开（#836）', () => {
  const { own, span, last, bands } = cut({ page: ['under', 'video', 'words', 'frame', 'top'], frame: ['beside', 'video2', 'inner'] })
  assert.deepEqual(keys(bands), ['below', 'video', 'above:1', { frame: ['in:frame', 'video2', 'above:1:frame'] }, 'above:2'])
  assert.deepEqual(Object.fromEntries(own), { under: 'below', video: 'video', words: 'above:1', frame: 'in:frame', beside: 'in:frame',
    video2: 'video2', inner: 'above:1:frame', top: 'above:2' })
  assert.deepEqual([...span.get('frame')], ['in:frame', 'video2', 'above:1:frame'], '画框的外壳在装着它内容的每一段里')
  assert.equal(last.get('frame'), 'above:1:frame', '盖在画框内容上面的东西画在最上面那段')
})

test('里面有视频的画框自成一个盒子，一层套一层也是；里面没有的照旧和别的画在一起（#836）', () => {
  const { bands } = cut({ page: ['frame', 'framed', 'words'], frame: ['beside', 'frame2'], frame2: ['video', 'over'], framed: ['alone'] })
  assert.deepEqual(keys(bands), ['below', { frame: ['in:frame', { frame2: ['in:frame2', 'video', 'above:1:frame2'] }] }, 'above:1'])
})

test('两个挨着的中间没有东西就没有中间那段；没有这类东西只有一段（#836）', () => {
  assert.deepEqual(keys(cut({ page: ['video', 'embed', 'words'] }).bands), ['below', 'video', 'embed', 'above:1'])
  assert.deepEqual(keys(cut({ page: ['under', 'words'] }).bands), ['below'])
})

test('别处加一个视频，原来各段的名字不变：里面开着的东西不重新载入（#836）', () => {
  const before = keys(cut({ page: ['under', 'video', 'words'] }).bands)
  const after = keys(cut({ page: ['under', 'video', 'words', 'video2', 'top'] }).bands)
  assert.deepEqual(after.slice(0, before.length), before)
})

// A frame's title measures itself on the page (renderer/frame-title-measure.js): here there is none, so a width is given.
globalThis.document ??= { createElement: () => ({ style: {}, getBoundingClientRect: () => ({ width: 40 }), remove() {} }), body: { append() {} } }
test('页面里各段的先后：开板时照画的先后，之后在的不挪，新的插在它下面那段后面（#836）', () => {
  const keys = (...list) => list.map(key => ({ key }))
  const first = standing([], keys('below', 'v1', 'above:v1'))
  assert.deepEqual(first, ['below', 'v1', 'above:v1'])
  // A video put on top is added at the end; one put under the first goes in after the bottom.
  assert.deepEqual(standing(first, keys('below', 'v1', 'above:v1', 'v2')), ['below', 'v1', 'above:v1', 'v2'])
  assert.deepEqual(standing(first, keys('below', 'v0', 'above:v0', 'v1', 'above:v1')), ['below', 'v0', 'above:v0', 'v1', 'above:v1'])
  // Brought to the front, a video keeps its place in the page (its z-index is what moves).
  assert.deepEqual(standing(first, keys('below', 'above:v1', 'v1')), ['below', 'v1', 'above:v1'])
  assert.deepEqual(standing(first, keys('below')), ['below'])
})

const stored = shapes => {
  const store = createCanvasStore()
  const film = { src: 'data:video/mp4;base64,AAAA', name: 'film.mp4', w: 320, h: 180, mimeType: 'video/mp4', isAnimated: true }
  const commands = [{ type: 'put', record: { id: 'asset:film', typeName: 'asset', type: 'video', meta: {}, props: film } }, ...shapes]
  store.loadStoreSnapshot(executeCanvasCommands(createCanvasSnapshot(), commands).snapshot)
  return store
}
const boardWith = (shapes, more) => {
  const scene = createScene(stored(shapes))
  try {
    const world = h(CanvasWorld, { camera: atom('camera', { x: 5, y: 6, z: 2 }), scene: { ...scene, ...quiet, ...more } })
    return renderToStaticMarkup(h(ThemeProvider, { theme: atom('theme', 'light') }, world))
  } finally { scene.dispose() }
}
const quiet = { videoState: atom('video state', null), embedInteraction: atom('embed interaction', null), heldEmbeds: atom('held embeds', []),
  focusedGroup: atom('focused group', null), editingId: atom('editing', null), reduceMotion: atom('reduce motion', false),
  eraserPreview: { read: () => false, opacity: (_, opacity) => opacity } }
const shape = (name, shapeType, x, props, more) => ({ type: 'create_shape', id: `shape:${name}`, shapeType, x, y: 0, props, ...more })
const video = (name, x, more) => shape(name, 'video', x, { w: 80, h: 45, assetId: 'asset:film' }, more)
const bandsOf = html => html.split('data-renderer-band="').slice(1).map(part => ({ key: part.slice(0, part.indexOf('"')), html: part }))
const owned = html => [...html.matchAll(/data-shape-id="shape:([\w-]+)"/g)].map(found => found[1])

test('带缩放的画面里只装视频自己或别的东西，不混装；每样只画一次，画框的裁剪每段都带着（#836）', () => {
  const html = boardWith([shape('under', 'geo', 0, { w: 50, h: 50 }), video('video', 10), shape('over', 'geo', 20, { w: 50, h: 50 }),
    shape('frame', 'frame', 100, { w: 300, h: 200 }), video('inside', 5, { parentId: 'shape:frame' }),
    shape('words', 'geo', 20, { w: 50, h: 50 }, { parentId: 'shape:frame' })])
  const bands = bandsOf(html)
  assert.equal(bands.length, 6)
  for (const band of bands) if (band.html.includes('<video')) assert.equal(owned(band.html).filter(name => name !== band.key.slice(6)).length, 0, band.key)
  assert.deepEqual(owned(html).sort(), ['frame', 'inside', 'over', 'under', 'video', 'words'])
  assert.equal(html.match(/<video/g).length, 2)
  assert.equal(html.match(/data-frame-clip="shape:frame"/g).length, 3, '画框自己一段、里面的视频一段、视频上面的一段')
  assert.equal(html.match(/data-shape-part="shape:frame"/g).length, 2)
  // Each band above the first is a box made a layer, with no transform of its own.
  for (const band of bands.filter(one => one.key !== 'below')) assert.match(band.html, /^[^"]*" style="[^"]*z-index:\d+;will-change:transform"/)
  assert.doesNotMatch(bands.find(one => one.key === 'below').html.slice(0, 120), /z-index|will-change/)
  assert.match(html, /data-renderer-carrier="" style="[^"]*z-index:0"/)
  // The bottom of the board is the first in the page, and the others stand in the order they are painted.
  assert.deepEqual(bands.map(band => band.key), ['below', 'shape:video', 'above:1', 'in:shape:frame', 'shape:inside', 'above:1:shape:frame'])
  // The box round it all is a layer of one size that clips: what is drawn after it stays above it.
  assert.match(html, /^<div data-renderer-held="" style="[^"]*right:0;bottom:0;overflow:hidden;will-change:transform">/)
})

// What fades a shape: every element round it, itself included, that is not opaque, each by its place in the page.
function fading(html, name) {
  const round = []
  for (const { 0: tag, 1: closing, 2: single, index } of html.matchAll(/<(\/?)[^>]*?(\/?)>/g)) {
    if (closing) round.pop()
    else if (!single) round.push({ index, opacity: Number(tag.match(/opacity:([\d.]+)/)?.[1] ?? 1) })
    if (tag.includes(`data-shape-id="shape:${name}"`)) return round.filter(one => one.opacity < 1)
  }
  return assert.fail(`页面里没有 ${name}`)
}
const fade = (name, opacity) => ({ type: 'update', id: `shape:${name}`, changes: { opacity } })
const inFrame = (name, x, parent = 'frame') => shape(name, 'geo', x, { w: 50, h: 50 }, { parentId: `shape:${parent}` })
const faded = opacity => [shape('frame', 'frame', 100, { w: 300, h: 200 }), inFrame('beside', 5), video('inside', 5, { parentId: 'shape:frame' }),
  inFrame('words', 10), fade('frame', opacity)]

test('半透明画框里视频上压着图：整个画框只淡一次，图后面透不出视频（#836）', () => {
  const html = boardWith(faded(.5)), [once, ...more] = fading(html, 'frame')
  assert.equal(once.opacity, .5)
  assert.deepEqual(more, [])
  for (const name of ['beside', 'inside', 'words']) assert.deepEqual(fading(html, name), [once], `${name} 和画框由同一处一起淡`)
})

test('老画板里带透明度的组合，里面有视频时也只淡一次（#836）', () => {
  const html = boardWith([video('inside', 5), shape('words', 'geo', 10, { w: 50, h: 50 }),
    { type: 'group_shapes', ids: ['shape:inside', 'shape:words'], groupId: 'shape:group' }, fade('group', .5)])
  const [once, ...more] = fading(html, 'group')
  assert.equal(once.opacity, .5)
  assert.deepEqual(more, [])
  for (const name of ['inside', 'words']) assert.deepEqual(fading(html, name), [once], name)
})

test('画框套画框，外层半透明、里层不透明，也只淡一次；两层都半透明就各淡一次（#836）', () => {
  const nested = inner => boardWith([shape('outer', 'frame', 0, { w: 500, h: 300 }), inFrame('mate', 5, 'outer'),
    shape('inner', 'frame', 100, { w: 300, h: 200 }, { parentId: 'shape:outer' }), video('inside', 5, { parentId: 'shape:inner' }),
    inFrame('words', 10, 'inner'), fade('outer', .5), fade('inner', inner)])
  const html = nested(1), [once] = fading(html, 'outer')
  for (const name of ['mate', 'inner', 'inside', 'words']) assert.deepEqual(fading(html, name), [once], name)
  const twice = nested(.8), [outer, inner] = fading(twice, 'inner')
  assert.deepEqual([outer.opacity, inner.opacity], [.5, .8])
  for (const name of ['inside', 'words']) assert.deepEqual(fading(twice, name), [outer, inner], name)
  assert.deepEqual(fading(twice, 'mate'), [outer])
})

test('拖不透明度滑块经过 100%、橡皮划过画框：只有盒子上那个数在变，别的都不挪，网页和视频不重新载入（#836）', () => {
  // The page with the number on the box taken out, and that number.
  const apart = html => {
    const [, number] = html.match(/data-renderer-box="shape:frame" style="[^"]*opacity:([\d.]+)"/)
    return [Number(number), html.replace(/(data-renderer-box="shape:frame" style="[^"]*opacity:)[\d.]+/, '$1').replaceAll(' data-erasing=""', '')]
  }
  const [whole, page] = apart(boardWith(faded(1)))
  assert.equal(whole, 1)
  for (const opacity of [.99, .5]) assert.deepEqual(apart(boardWith(faded(opacity))), [opacity, page], String(opacity))
  const under = id => id === 'shape:frame', eraserPreview = { read: under, opacity: (id, opacity) => under(id) ? opacity * .3 : opacity }
  assert.deepEqual(apart(boardWith(faded(1), { eraserPreview })), [.3, page])
})

test('没有视频和网页框的画板只有一段，画法和原来一样（#836）', () => {
  const html = boardWith([shape('under', 'geo', 0, { w: 50, h: 50 }), shape('frame', 'frame', 100, { w: 300, h: 200 })])
  assert.deepEqual(bandsOf(html).map(band => band.key), ['below'])
  assert.doesNotMatch(html, /z-index|will-change|data-shape-part|data-renderer-box/)
  assert.match(html, /^<div data-renderer-held="" style="display:contents">/)
})

// So many frames that paid for a move, each as long as that.
const told = (judge, time, count) => {
  let held
  for (let i = 0; i < count; i++) held = judge(time)
  return held
}

test('跟得上的画板从头到尾不换画法；偶尔慢一两组、中间有一组快的也不换（#943）', () => {
  const judge = createJudge()
  assert.equal(told(judge, 17, FRAMES * 20), false)
  for (let i = 0; i < 4; i++) {
    assert.equal(told(judge, 40, FRAMES * (LOOKS - 1)), false, '慢的组数不够')
    assert.equal(told(judge, 17, FRAMES), false, '中间一组快的，从头数')
  }
  // A few long frames in a look leave its middle one short.
  for (let i = 0; i < LOOKS * 2; i++) {
    told(judge, 300, 3)
    assert.equal(told(judge, 17, FRAMES - 3), false)
  }
})

test('连着三组超过 20 毫秒才换上；换的那几帧不算；快回来了就一直托着（#943）', () => {
  const judge = createJudge()
  assert.equal(told(judge, 33, FRAMES * LOOKS - 1), false)
  assert.equal(judge(33), true, '第三组量完当场换')
  assert.equal(told(judge, 300, SKIP), true)
  assert.equal(told(judge, 17, FRAMES), true)
  assert.equal(told(judge, 300, FRAMES * 10), true, '定下来以后不换回去')
})

test('换了没变快就换回来，这块画板本次打开不再试：每两帧才画一次的机器走这条（#943）', () => {
  const judge = createJudge()
  told(judge, 33, FRAMES * LOOKS + SKIP)
  assert.equal(told(judge, 33, FRAMES - 1), true)
  assert.equal(judge(33), false)
  assert.equal(told(judge, 100, FRAMES * 10), false)
})

test('换上后快到八成以下，或者已经不超过 20 毫秒，都算变快了（#943）', () => {
  const after = (before, held) => {
    const judge = createJudge()
    told(judge, before, FRAMES * LOOKS + SKIP)
    return told(judge, held, FRAMES)
  }
  assert.equal(after(40, 32), true, '八成')
  assert.equal(after(40, 33), false, '不到八成、还是慢')
  assert.equal(after(21, 19), true, '没到八成，但不慢了')
})

test('只量画板动过之后画它的那一帧，停着的不量（#943）', () => {
  let asked = null
  const host = { requestAnimationFrame: tick => { asked = tick; return 1 }, cancelAnimationFrame: () => { asked = null } }
  const frame = at => {
    const tick = asked
    asked = null
    tick?.(at)
  }
  const paid = [], watch = watchMoves(host, time => paid.push(time))
  watch.moved()
  frame(100)
  watch.moved()
  frame(140)
  frame(157)
  assert.deepEqual(paid, [40, 17])
  assert.equal(asked, null, '没再动就停下')
  // Long after: what lies between is no frame's time.
  watch.moved()
  frame(900)
  frame(917)
  assert.deepEqual(paid, [40, 17, 17])
  watch.moved()
  watch.stop()
  assert.equal(asked, null)
})
