import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { preflightCanvasExport, CANVAS_EXPORT_LIMITS } from '../renderer/index.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { createCanvasExport } from '../engine/index.js'

// Every number is a legacy v0.0.106 print viewBox recorded with the same
// synthetic shapes: offscreen native Mod+P, runs print-1796020512381 (range),
// print-1796021517598 (padding) and the large-range run in the lead's scratch.
const asset = { id: 'asset:synthetic', typeName: 'asset', type: 'image', props: { name: 's.png', src: 'data:image/png;base64,iVBORw0KGgo=', w: 80, h: 60, mimeType: 'image/png', isAnimated: false }, meta: {} }
const geo = (id, x, y, props = {}, parentId) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 160, h: 100, fill: 'solid', dash: 'solid', ...props }, ...(parentId && { parentId: `shape:${parentId}` }) })
const image = (id, x, y, w, h, parentId) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'image', x, y, props: { w, h, assetId: asset.id }, ...(parentId && { parentId: `shape:${parentId}` }) })
const frame = (id, x, y, w, h) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'frame', x, y, props: { w, h, name: 'Synthetic' } })
const build = (commands, edit) => { const { snapshot } = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'put', record: asset }, ...commands]); edit?.(snapshot.store); return snapshot }

// The exact options the print destination hands to the renderer.
async function range(snapshot, ids) {
  const f = await creationFixture(); let options
  const exporter = createCanvasExport({ session: { ...f.session, store: { getStoreSnapshot: () => snapshot } }, interaction: { state: { get: () => ({ ...f.interaction.state.get(), selectedIds: ids || [] }) } }, download() {},
    render: async (_snapshot, value) => { options = value; return { status: 'complete', bytes: new Uint8Array([1]), mime: 'image/svg+xml' } }, print() {} })
  try { await exporter.run({ destination: 'print', format: 'svg' }) } finally { exporter.dispose(); f.close() }
  return preflightCanvasExport(snapshot, options)
}
const box = async (snapshot, ...ids) => { const size = await range(snapshot, ids.map(id => `shape:${id}`)); return size.status === 'empty' ? null : Object.values(size.bounds) }
const near = (actual, expected) => assert.ok(actual && actual.every((value, n) => Math.abs(value - expected[n]) <= 2), `${actual} 应为 ${expected}`)

test('普通对象按几何外框四边加32，线条再粗也不变；整页和选择同一规则', async () => {
  const pair = build([geo('a', 230, 220), geo('b', 850, 420)])
  assert.deepEqual(await box(pair, 'a'), [198, 188, 224, 164])
  assert.deepEqual(await box(pair, 'a', 'b'), [198, 188, 844, 364])
  assert.deepEqual(await box(pair), [198, 188, 844, 364])
  assert.deepEqual(await box(build([geo('a', 230, 220, { size: 'xl', dash: 'draw', scale: 8 })]), 'a'), [198, 188, 224, 164])
})

test('单独一张图片或一个框不留白，含没有选择时整页只有它、在组里、旋转后的外接框', async () => {
  const picture = build([image('a', 220, 220, 200, 140)])
  assert.deepEqual(await box(picture, 'a'), [220, 220, 200, 140]); assert.deepEqual(await box(picture), [220, 220, 200, 140])
  near(await box(build([image('a', 220, 220, 200, 140)], store => { store['shape:a'].rotation = .4 }), 'a'), [165.48, 220, 238.73, 206.83])
  const framed = build([frame('frame', 120, 150, 430, 340), geo('a', 30, 40, {}, 'frame'), geo('b', 350, 290, {}, 'frame')])
  assert.deepEqual(await box(framed, 'frame'), [120, 150, 430, 340]); assert.deepEqual(await box(framed), [120, 150, 430, 340])
  near(await box(build([frame('frame', 120, 150, 430, 340)], store => { store['shape:frame'].rotation = .3 }), 'frame'), [19.52, 150, 511.27, 451.89])
  assert.deepEqual(await box(build([image('a', 220, 220, 200, 140), image('b', 600, 300, 120, 90)]), 'a', 'b'), [188, 188, 564, 234])
})

test('被框裁掉的部分不算范围；完全裁掉的对象单独打印等于没有内容', async () => {
  const framed = build([frame('frame', 120, 150, 430, 340), geo('a', 30, 40, {}, 'frame'), geo('b', 350, 290, {}, 'frame'), image('img', 350, 290, 160, 120, 'frame'), geo('out', 600, 10, { w: 60, h: 60 }, 'frame')])
  assert.deepEqual(await box(framed, 'b'), [438, 408, 144, 114])
  assert.deepEqual(await box(framed, 'img'), [470, 440, 80, 50])
  assert.equal(await box(framed, 'out'), null)
  assert.deepEqual(await box(framed, 'out', 'a'), [118, 158, 224, 164])
})

test('便签按纸面外框，文字按文字框，组按子形状并集', async () => {
  assert.deepEqual(await box(build([{ type: 'create_shape', id: 'shape:note', shapeType: 'note', x: 500, y: 300 }]), 'note'), [468, 268, 264, 264])
  const grouped = build([geo('a', 150, 180), geo('b', 360, 250), { type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:group' }])
  const group = Object.values(grouped.store).find(record => record.type === 'group')
  assert.deepEqual(await box(grouped, group.id.slice(6)), [118, 148, 434, 234]); assert.deepEqual(await box(grouped), [118, 148, 434, 234])
  assert.deepEqual(await box(grouped, 'a'), [118, 148, 224, 164])
})

test('椭圆旋转按真实外框，不按未旋转方框的外接框', async () => {
  const ellipse = build([geo('a', 0, 0, { w: 200, h: 100, geo: 'ellipse' })], store => { store['shape:a'].rotation = Math.PI / 4 })
  const [, , w, h] = await box(ellipse, 'a'), side = 2 * Math.hypot(100, 50) / Math.SQRT2 + 64
  near([w, h], [side, side])
})

test('再大的画板也能打印：声明尺寸缩进上限，画面范围和比例不变；下载的上限不放宽', async () => {
  for (const [x, y, expected] of [[30000, 250, [198, 188, 29994, 194]], [30000, 30000, [198, 188, 29994, 29944]], [200000, 250, [198, 188, 199994, 194]]]) {
    const snapshot = build([geo('a', 230, 220), geo('b', x, y)]), size = await range(snapshot)
    assert.deepEqual(Object.values(size.bounds), expected)
    assert.ok(size.width <= CANVAS_EXPORT_LIMITS.edge && size.height <= CANVAS_EXPORT_LIMITS.edge && size.width * size.height <= CANVAS_EXPORT_LIMITS.pixels, `${size.width}x${size.height}`)
    assert.ok(size.width >= 1 && size.height >= 1 && Math.abs(size.height - size.width * expected[3] / expected[2]) <= 1)
    assert.throws(() => preflightCanvasExport(snapshot, { format: 'svg' }), { code: 'export-size-limit' })
  }
  const small = await range(build([geo('a', 230, 220)]))
  assert.deepEqual([small.scale, small.width, small.height], [1, 224, 164])
  for (let w = 8100; w <= 8300; w += 7) for (const h of [1, 100, 1953, 4001]) {
    const size = preflightCanvasExport(build([geo('a', 0, 0)]), { bounds: { x: 0, y: 0, w, h }, scale: 1, fit: true })
    assert.ok(size.width <= CANVAS_EXPORT_LIMITS.edge && size.width * size.height <= CANVAS_EXPORT_LIMITS.pixels)
  }
})

test('量法只有墨迹和几何两种，未知量法拒绝；默认量法不变', () => {
  const snapshot = build([geo('a', 230, 220)])
  assert.throws(() => preflightCanvasExport(snapshot, { measure: 'paper' }), { code: 'output', detail: /^Export bounds are measured by ink or/ })
  assert.deepEqual(preflightCanvasExport(snapshot, { scale: 1 }), preflightCanvasExport(snapshot, { scale: 1, measure: 'ink' }))
})
