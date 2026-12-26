import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands, describeEdit } from '../engine/index.js'
import { getShapePageBounds } from '../renderer/geometry.js'
import { createExportScene } from '../renderer/export-scene.js'
import { exportBounds } from '../renderer/export-bounds.js'
import { annotationPlan } from '../engine/interaction/annotation-plan.js'
import { creationFixture } from './creation-test-fixture.mjs'

const geo = (id, x, y, more = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 80, h: 60, fill: 'solid' }, ...more })
const frame = (id, x, y, w, h, props = {}, more = {}) => ({
  type: 'create_shape', id: `shape:${id}`, shapeType: 'frame', x, y, props: { w, h, name: '', ...props }, ...more,
})
const embed = (id, x, y, url, meta = {}) => ({
  type: 'create_shape', id: `shape:${id}`, shapeType: 'embed', x, y, props: { w: 200, h: 120, url }, meta,
})
const asset = (id, type, props) => ({ type: 'put', record: { id: `asset:${id}`, typeName: 'asset', type, meta: {}, props } })
const near = (a, b, what = '') => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} ≠ ${b}`)
const ids = rows => rows.map(row => row.id)
const row = (f, id) => f.interaction.getLayers().find(entry => entry.id === id)
function failure(run) {
  try { run() } catch (error) { return error }
  assert.fail('应当出错')
}

test('图层列表：最上面的排最前，框里组里的缩进，名字、种类、下级和素材照规矩算', async () => {
  const long = '一二三四五六七八九十'.repeat(6)
  const f = await creationFixture({ commands: [
    frame('F', 100, 100, 400, 300, { name: '画框甲' }),
    { type: 'create_shape', id: 'shape:C', shapeType: 'geo', parentId: 'shape:F', x: 20, y: 20, props: { w: 40, h: 30 } },
    geo('G1', 600, 100), geo('G2', 700, 100),
    { type: 'group_shapes', ids: ['shape:G1', 'shape:G2'], groupId: 'shape:GRP' },
    asset('pic', 'image', { name: '风景照.png', src: '/assets/scenery.png', w: 80, h: 60, mimeType: 'image/png', isAnimated: false }),
    { type: 'create_shape', id: 'shape:I', shapeType: 'image', x: 600, y: 200, props: { w: 80, h: 60, assetId: 'asset:pic' } },
    { type: 'create_shape', id: 'shape:T', shapeType: 'text', text: long, x: 900, y: 100 },
    embed('B', 900, 300, 'data:text/html,<p>x</p>', { cowartHtmlDraft: true }),
    embed('B2', 900, 400, 'data:text/html,<p>film</p>', { cowartHtmlDraft: true, cowartFilm: true }),
  ] })
  try {
    const rows = f.interaction.getLayers()
    assert.ok(Object.isFrozen(rows) && rows.every(Object.isFrozen))
    assert.deepEqual(ids(rows), ['shape:B2', 'shape:B', 'shape:T', 'shape:I', 'shape:GRP', 'shape:G2', 'shape:G1', 'shape:F', 'shape:C'])
    assert.deepEqual(rows.map(entry => entry.depth), [0, 0, 0, 0, 0, 1, 1, 0, 1])
    assert.deepEqual(rows.map(entry => entry.kind), ['film', 'page', 'text', 'image', 'group', 'geo', 'geo', 'frame', 'geo'])
    assert.deepEqual(rows.map(entry => entry.name), ['', '', '一二三四五六七八九十'.repeat(4), '风景照', '', '', '', '画框甲', ''])
    assert.deepEqual(rows.map(entry => entry.kids), [0, 0, 0, 0, 2, 0, 0, 1, 0])
    assert.deepEqual(rows.map(entry => entry.src), [null, null, null, '/assets/scenery.png', null, null, null, null, null])
    assert.deepEqual(rows.map(entry => [entry.type, entry.parentId, entry.hidden, entry.locked]), [
      ['embed', 'page:page', false, false], ['embed', 'page:page', false, false], ['text', 'page:page', false, false],
      ['image', 'page:page', false, false], ['group', 'page:page', false, false], ['geo', 'shape:GRP', false, false],
      ['geo', 'shape:GRP', false, false], ['frame', 'page:page', false, false], ['geo', 'shape:F', false, false],
    ])
  } finally { f.close() }
})

test('图层列表：AI 框和网页框各有各的种类，起过名的压过素材文件名，链接用标题或网址', async () => {
  const f = await creationFixture({ commands: [
    { type: 'create_shape', id: 'shape:slides', shapeType: 'frame', x: 100, y: 100, props: { w: 300, h: 200 }, meta: { cowartAiSlides: true } },
    { type: 'create_shape', id: 'shape:aiImg', shapeType: 'frame', x: 500, y: 100, props: { w: 200, h: 200 }, meta: { cowartAiImageHolder: true } },
    { type: 'create_shape', id: 'shape:aiDraft', shapeType: 'frame', x: 750, y: 100, props: { w: 200, h: 200 }, meta: { cowartAiDraftHolder: true } },
    { type: 'create_shape', id: 'shape:aiFilm', shapeType: 'frame', x: 1000, y: 100, props: { w: 200, h: 200 },
      meta: { cowartAiDraftHolder: true, cowartAiFilmHolder: true } },
    embed('embed', 100, 400, 'https://example.invalid/odd'),
    asset('bm', 'bookmark', { src: 'https://example.invalid/page', title: 'Example 页面', description: '', image: '', favicon: '' }),
    { type: 'put', record: { id: 'shape:bm', typeName: 'shape', type: 'bookmark', x: 400, y: 400, rotation: 0, index: 'aZ',
      parentId: 'page:page', isLocked: false, opacity: 1, meta: {}, props: { w: 300, h: 46, url: 'https://example.invalid/page', assetId: 'asset:bm' } } },
    asset('named', 'image', { name: '文件.png', src: '/assets/file.png', w: 80, h: 60, mimeType: 'image/png', isAnimated: false }),
    { type: 'create_shape', id: 'shape:named', shapeType: 'image', x: 700, y: 400, props: { w: 80, h: 60, assetId: 'asset:named' },
      meta: { hicanvasName: '我的名字' } },
  ] })
  try {
    const byId = Object.fromEntries(f.interaction.getLayers().map(entry => [entry.id, entry]))
    assert.deepEqual(Object.keys(byId).sort(), ['shape:aiDraft', 'shape:aiFilm', 'shape:aiImg', 'shape:bm', 'shape:embed', 'shape:named', 'shape:slides'])
    assert.deepEqual(['shape:aiFilm', 'shape:aiDraft', 'shape:aiImg', 'shape:slides'].map(id => byId[id].kind).sort(),
      ['ai-draft', 'ai-film', 'ai-image', 'slides'])
    assert.equal(byId['shape:embed'].kind, 'embed')
    assert.equal(byId['shape:embed'].name, 'https://example.invalid/odd')
    assert.equal(byId['shape:bm'].kind, 'bookmark')
    assert.equal(byId['shape:bm'].name, 'Example 页面')
    assert.equal(byId['shape:named'].name, '我的名字')
  } finally { f.close() }
})

test('图层列表：幻灯片里的页按页序排，第一页在最上面', async () => {
  const deck = { type: 'create_shape', id: 'shape:deck', shapeType: 'frame', x: 50, y: 100, props: { w: 1048, h: 600 }, meta: { cowartAiSlides: true } }
  const page = (id, x, w) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'image', parentId: 'shape:deck', x, y: 12, props: { w, h: 140 } })
  const f = await creationFixture({ commands: [deck, page('p3', 850, 180), page('p2', 400, 360), page('p1', 12, 240)] })
  try {
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:deck', 'shape:p1', 'shape:p2', 'shape:p3'])
    assert.deepEqual(f.interaction.getLayers().map(entry => entry.depth), [0, 1, 1, 1])
  } finally { f.close() }
})

test('图层列表：拖动位置和改样式还给同一个数组，锁、透明度、名字、文字、链接、素材、增删才重算', async () => {
  const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const f = await creationFixture({ commands: [
    geo('A', 100, 100, { props: { w: 80, h: 60, fill: 'solid', richText: doc('原来的字') } }),
    asset('pic', 'image', { name: '旧名.png', src: '/assets/old.png', w: 80, h: 60, mimeType: 'image/png', isAnimated: false }),
    { type: 'create_shape', id: 'shape:I', shapeType: 'image', x: 300, y: 100, props: { w: 80, h: 60, assetId: 'asset:pic' } },
  ] })
  try {
    const first = f.interaction.getLayers()
    f.pointer('down', 140, 130); f.pointer('move', 180, 150)
    assert.equal(f.interaction.getLayers(), first, '拖动过程中不重算')
    await f.pointer('up', 180, 150)
    assert.ok(f.current().store['shape:A'].x > 100)
    assert.equal(f.interaction.getLayers(), first, '松手落盘后还是同一张表')
    await f.remote([{ type: 'update', id: 'shape:A', changes: { props: { color: 'red' } } }])
    assert.equal(f.interaction.getLayers(), first, '改颜色不重算')
    await f.remote([{ type: 'update', id: 'shape:A', changes: { opacity: 0.5 } }])
    const faded = f.interaction.getLayers()
    assert.notEqual(faded, first, '透明度变了重算')
    assert.equal(row(f, 'shape:A').hidden, false)
    await f.remote([{ type: 'update', id: 'shape:A', changes: { props: { richText: doc('换过的字') } } }])
    const texted = f.interaction.getLayers()
    assert.notEqual(texted, faded, '文字变了重算')
    assert.equal(row(f, 'shape:A').name, '换过的字')
    await f.remote([{ type: 'rename_shape', id: 'shape:A', name: '新名字' }])
    const renamed = f.interaction.getLayers()
    assert.notEqual(renamed, texted, '名字变了重算')
    assert.equal(row(f, 'shape:A').name, '新名字')
    await f.remote([{ type: 'toggle_lock', ids: ['shape:A'] }])
    const locked = f.interaction.getLayers()
    assert.notEqual(locked, renamed, '锁变了重算')
    assert.equal(row(f, 'shape:A').locked, true)
    await f.remote([{ type: 'update', id: 'asset:pic', changes: { props: { name: '新名.png' } } }])
    const media = f.interaction.getLayers()
    assert.notEqual(media, locked, '素材变了重算')
    assert.equal(row(f, 'shape:I').name, '新名')
    await f.remote([{ type: 'create_shape', id: 'shape:new', shapeType: 'geo', x: 500, y: 100 }])
    const added = f.interaction.getLayers()
    assert.notEqual(added, media, '加了东西重算')
    assert.equal(added[0].id, 'shape:new')
    await f.remote([{ type: 'delete', ids: ['shape:new'] }])
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:I', 'shape:A'])
  } finally { f.close() }
})

test('改名：画框写 props.name，别的写 meta.hicanvasName，空串等于没起名，一步撤销', async () => {
  const f = await creationFixture({ commands: [
    frame('F', 100, 100, 300, 200, { name: '旧框名' }),
    geo('G', 500, 100, { text: '原来的字' }),
  ] })
  try {
    const before = structuredClone(f.current())
    await f.interaction.renameShape('shape:F', ' 新框名 ')
    assert.equal(f.current().store['shape:F'].props.name, '新框名')
    assert.equal(f.current().store['shape:F'].meta.hicanvasName, undefined)
    assert.equal(row(f, 'shape:F').name, '新框名')
    await f.interaction.renameShape('shape:G', '新图形')
    assert.equal(f.current().store['shape:G'].meta.hicanvasName, '新图形')
    assert.equal(f.current().store['shape:G'].props.name, undefined)
    assert.equal(row(f, 'shape:G').name, '新图形')
    await f.interaction.renameShape('shape:G', '')
    assert.equal(row(f, 'shape:G').name, '原来的字', '空串等于没起名，退回里面的字')
    await f.interaction.renameShape('shape:F', '')
    assert.equal(row(f, 'shape:F').name, '')
    await f.session.undo(); assert.equal(row(f, 'shape:F').name, '新框名')
    await f.session.undo(); assert.equal(row(f, 'shape:G').name, '新图形')
    await f.session.undo(); assert.equal(row(f, 'shape:G').name, '原来的字')
    await f.session.undo(); assert.equal(row(f, 'shape:F').name, '旧框名')
    assert.deepEqual(f.current(), before)
  } finally { f.close() }
})

test('隐藏与显示：隐藏记 opacity 0 和原值，显示还回原值并清掉 meta，一步撤销', async () => {
  const f = await creationFixture({ commands: [
    geo('A', 100, 100),
    { type: 'update', id: 'shape:A', changes: { opacity: 0.4 } },
  ] })
  try {
    const before = structuredClone(f.current())
    await f.interaction.setHidden('shape:A', true)
    assert.equal(f.current().store['shape:A'].opacity, 0)
    assert.equal(f.current().store['shape:A'].meta.hicanvasOpacity, 0.4)
    assert.equal(row(f, 'shape:A').hidden, true)
    await f.interaction.setHidden('shape:A', true)
    assert.equal(f.current().store['shape:A'].meta.hicanvasOpacity, 0.4, '已经隐藏的不把原值改成 0')
    await f.interaction.setHidden('shape:A', false)
    assert.equal(f.current().store['shape:A'].opacity, 0.4)
    assert.equal(Object.hasOwn(f.current().store['shape:A'].meta, 'hicanvasOpacity'), false)
    assert.equal(row(f, 'shape:A').hidden, false)
    await f.session.undo(); assert.equal(f.current().store['shape:A'].opacity, 0)
    await f.session.undo(); assert.equal(f.current().store['shape:A'].opacity, 0.4)
    assert.deepEqual(f.current(), before)
  } finally { f.close() }
})

test('换位置：上下挪和放进画框、编组都不动画板上的位置，一步撤销', async () => {
  const f = await creationFixture({ commands: [
    frame('F', 100, 100, 400, 300),
    geo('A', 150, 150), geo('B', 300, 150), geo('C', 500, 150),
  ] })
  try {
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:C', 'shape:B', 'shape:A', 'shape:F'])
    const before = structuredClone(f.current())
    const aBox = getShapePageBounds(before, 'shape:A')
    await f.interaction.placeShapes(['shape:A'], 'shape:C', 'above')
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:A', 'shape:C', 'shape:B', 'shape:F'])
    assert.equal(f.current().store['shape:A'].parentId, 'page:page')
    assert.equal(f.current().store['shape:A'].x, 150)
    assert.equal(f.current().store['shape:A'].y, 150)
    await f.session.undo()
    assert.deepEqual(f.current(), before)
    await f.interaction.placeShapes(['shape:A'], 'shape:F', 'into')
    assert.equal(f.current().store['shape:A'].parentId, 'shape:F')
    assert.deepEqual(getShapePageBounds(f.current(), 'shape:A'), aBox, '放进画框后画板上的位置不变')
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:C', 'shape:B', 'shape:F', 'shape:A'])
    assert.equal(row(f, 'shape:F').kids, 1)
    await f.interaction.placeShapes(['shape:A'], 'shape:B', 'below')
    assert.equal(f.current().store['shape:A'].parentId, 'page:page')
    assert.deepEqual(getShapePageBounds(f.current(), 'shape:A'), aBox, '移出画框后画板上的位置不变')
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:C', 'shape:B', 'shape:A', 'shape:F'])
    await f.interaction.placeShapes(['shape:B'], 'shape:C', 'above')
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:B', 'shape:C', 'shape:A', 'shape:F'])
  } finally { f.close() }
})

test('换位置：可以放进编组，画板上的位置不变', async () => {
  const f = await creationFixture({ commands: [
    geo('G1', 400, 100), geo('G2', 550, 100),
    { type: 'group_shapes', ids: ['shape:G1', 'shape:G2'], groupId: 'shape:GRP' },
    geo('A', 150, 100),
  ] })
  try {
    const before = getShapePageBounds(f.current(), 'shape:A')
    await f.interaction.placeShapes(['shape:A'], 'shape:GRP', 'into')
    assert.equal(f.current().store['shape:A'].parentId, 'shape:GRP')
    assert.deepEqual(getShapePageBounds(f.current(), 'shape:A'), before)
    assert.equal(row(f, 'shape:A').depth, 1)
    assert.equal(row(f, 'shape:GRP').kids, 3)
  } finally { f.close() }
})

test('换位置：锁住的、放进锁住的画框、自己套自己都拒绝，报错字和 reparent_shapes 一样', () => {
  const seeded = executeCanvasCommands(createCanvasSnapshot(), [
    frame('F', 100, 100, 300, 200), geo('D', 120, 120, { parentId: 'shape:F' }),
    frame('L', 500, 100, 300, 200), geo('C', 20, 20, { parentId: 'shape:L' }),
    geo('A', 50, 50), geo('B', 250, 50),
    { type: 'toggle_lock', ids: ['shape:L'] }, { type: 'toggle_lock', ids: ['shape:A'] },
  ]).snapshot
  const fail = commands => failure(() => executeCanvasCommands(seeded, commands))
  const same = (a, b) => {
    assert.equal(a.message, b.message)
    assert.equal(describeEdit(a, 'en'), describeEdit(b, 'en'))
    assert.equal(describeEdit(a, 'zh-cn'), a.message)
  }
  same(
    fail([{ type: 'place_shapes', ids: ['shape:A'], targetId: 'shape:B', where: 'above' }]),
    fail([{ type: 'reparent_shapes', ids: ['shape:A'], parentId: 'page:page' }]),
  )
  same(
    fail([{ type: 'place_shapes', ids: ['shape:B'], targetId: 'shape:L', where: 'into' }]),
    fail([{ type: 'reparent_shapes', ids: ['shape:B'], parentId: 'shape:L' }]),
  )
  same(
    fail([{ type: 'place_shapes', ids: ['shape:F'], targetId: 'shape:D', where: 'into' }]),
    fail([{ type: 'reparent_shapes', ids: ['shape:F'], parentId: 'shape:D' }]),
  )
  same(
    fail([{ type: 'place_shapes', ids: ['shape:F'], targetId: 'shape:F', where: 'into' }]),
    fail([{ type: 'reparent_shapes', ids: ['shape:F'], parentId: 'shape:F' }]),
  )
  const where = fail([{ type: 'place_shapes', ids: ['shape:B'], targetId: 'shape:C', where: 'beside' }])
  assert.equal(where.message, '换位置的方向必须是 above、below 或 into。')
  assert.equal(describeEdit(where, 'en'), 'Where to move must be above, below or into.')
  const name = fail([{ type: 'rename_shape', id: 'shape:B', name: 3 }])
  assert.equal(name.message, '名字需要是文字。')
  assert.equal(describeEdit(name, 'en'), 'A name must be text.')
  const hidden = fail([{ type: 'set_shapes_hidden', ids: ['shape:B'], hidden: 'yes' }])
  assert.equal(hidden.message, '隐藏或显示需要布尔值。')
  assert.equal(describeEdit(hidden, 'en'), 'Hiding or showing needs true or false.')
})

test('换位置：幻灯片里挪页改左右位置、页序跟着变，一步撤销', async () => {
  const deck = { type: 'create_shape', id: 'shape:deck', shapeType: 'frame', x: 50, y: 100, props: { w: 1048, h: 600 }, meta: { cowartAiSlides: true } }
  const page = (id, x, w) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'image', parentId: 'shape:deck', x, y: 12, props: { w, h: 140 } })
  const f = await creationFixture({ commands: [deck, page('p1', 40, 240), page('p2', 400, 360), page('p3', 850, 180)] })
  try {
    const before = structuredClone(f.current())
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:deck', 'shape:p1', 'shape:p2', 'shape:p3'])
    await f.interaction.placeShapes(['shape:p3'], 'shape:p1', 'above')
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:deck', 'shape:p3', 'shape:p1', 'shape:p2'])
    const now = f.current().store
    assert.deepEqual([now['shape:p3'].x, now['shape:p1'].x, now['shape:p2'].x], [12, 224, 496])
    await f.interaction.placeShapes(['shape:p1'], 'shape:p2', 'below')
    assert.deepEqual(ids(f.interaction.getLayers()), ['shape:deck', 'shape:p3', 'shape:p2', 'shape:p1'])
    await f.session.undo(); await f.session.undo()
    assert.deepEqual(f.current(), before)
  } finally { f.close() }
})

test('换位置：幻灯片重排要动到锁住的页时整笔拒绝，和排版原来一样', () => {
  const deck = { type: 'create_shape', id: 'shape:deck', shapeType: 'frame', x: 50, y: 100, props: { w: 1048, h: 600 }, meta: { cowartAiSlides: true } }
  const page = (id, x, w) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'image', parentId: 'shape:deck', x, y: 12, props: { w, h: 140 } })
  const laid = executeCanvasCommands(createCanvasSnapshot(), [deck, page('p1', 12, 240), page('p2', 284, 360), page('p3', 676, 180)]).snapshot
  const snapshot = executeCanvasCommands(laid, [{ type: 'toggle_lock', ids: ['shape:p2'] }]).snapshot
  const before = structuredClone(snapshot)
  const error = failure(() => executeCanvasCommands(snapshot, [
    { type: 'place_shapes', ids: ['shape:p3'], targetId: 'shape:p1', where: 'above' },
  ]))
  assert.equal(error.code, 'slides-layout-locked')
  assert.equal(error.message, '幻灯片里有锁定的页，无法重新排版。')
  assert.deepEqual(snapshot, before)
})

test('按列表选中：框里组里、锁住显示着的都能选；看不见才挪画面，最多放大到 120%，四边留白', async () => {
  const f = await creationFixture({ reduceMotion: true, commands: [
    frame('F', 100, 100, 300, 200),
    { type: 'create_shape', id: 'shape:C', shapeType: 'geo', parentId: 'shape:F', x: 30, y: 40, props: { w: 60, h: 40 } },
    geo('G1', 500, 100), geo('G2', 600, 100),
    { type: 'group_shapes', ids: ['shape:G1', 'shape:G2'], groupId: 'shape:GRP' },
    geo('L', 500, 300), { type: 'toggle_lock', ids: ['shape:L'] },
    geo('H', 5000, 3000), { type: 'set_shapes_hidden', ids: ['shape:H'], hidden: true },
  ] })
  try {
    const state = () => f.interaction.state.get()
    const start = { ...state().camera }
    assert.deepEqual(start, { x: 0, y: 0, z: 1 })
    assert.equal(f.interaction.selectLayers(['shape:C']), true)
    assert.deepEqual(state().selectedIds, ['shape:C'], '框里的能选')
    assert.deepEqual(state().camera, start, '看得见就不挪')
    assert.equal(f.interaction.selectLayers(['shape:G1']), true)
    assert.deepEqual(state().selectedIds, ['shape:G1'], '组里的能选')
    assert.deepEqual(state().camera, start)
    assert.equal(f.interaction.selectLayers(['shape:L']), true)
    assert.deepEqual(state().selectedIds, ['shape:L'], '锁住且显示着的能选')
    assert.equal(state().selectionLocked, true)
    assert.deepEqual(state().camera, start)
    assert.equal(f.interaction.selectLayers(['shape:H']), false)
    assert.deepEqual(state().selectedIds, ['shape:L'], '隐藏的不选，原来的选择不变')
    const { camera, viewport } = state()
    assert.equal(camera.z, 1.2, '最多放大到 120%')
    assert.notDeepEqual(camera, start)
    const left = (5000 + camera.x) * camera.z, top = (3000 + camera.y) * camera.z
    const w = 80 * camera.z, h = 60 * camera.z
    near(left, 592, '左边留白'); near(top, 352, '上边留白')
    assert.ok(left >= 48 - 1e-6 && top >= 72 - 1e-6)
    assert.ok(left + w <= viewport.w - 48 + 1e-6 && top + h <= viewport.h - 96 + 1e-6)
    f.interaction.select('all')
    assert.deepEqual([...state().selectedIds].sort(), ['shape:F', 'shape:GRP'], '全选不算隐藏的和锁住的')
  } finally { f.close() }
})

test('按列表同时选画框和它里面的东西只留画框，挪动时里面的只跟着挪一次；只选组里一样时进到那个组', async () => {
  const f = await creationFixture({ reduceMotion: true, commands: [
    frame('F', 100, 100, 300, 200),
    { type: 'create_shape', id: 'shape:C', shapeType: 'geo', parentId: 'shape:F', x: 30, y: 40, props: { w: 60, h: 40 } },
    geo('G1', 500, 100), geo('G2', 600, 100),
    { type: 'group_shapes', ids: ['shape:G1', 'shape:G2'], groupId: 'shape:GRP' },
  ] })
  try {
    const state = () => f.interaction.state.get()
    assert.equal(f.interaction.selectLayers(['shape:C', 'shape:F']), true)
    assert.deepEqual(state().selectedIds, ['shape:F'])
    assert.equal(f.interaction.selectLayers(['shape:G1']), true)
    assert.equal(state().focusedGroupId, 'shape:GRP')
  } finally { f.close() }
})

test('图层里藏起的东西和它里面的不导出、不撑大范围、不进发给 AI 的截图；没有标记的透明对象照旧', () => {
  const { snapshot } = executeCanvasCommands(createCanvasSnapshot(), [
    { type: 'create_shape', id: 'shape:img', shapeType: 'image', x: 0, y: 0 },
    frame('F', 3000, 3000, 200, 200),
    { type: 'create_shape', id: 'shape:in', shapeType: 'geo', parentId: 'shape:F', x: 10, y: 10, props: { w: 50, h: 50 } },
    geo('clear', 400, 0), { type: 'update', id: 'shape:clear', changes: { opacity: 0 } },
    { type: 'create_shape', id: 'shape:note', shapeType: 'text', x: 20, y: 20, meta: { cowartAnnotationText: true } },
    { type: 'set_shapes_hidden', ids: ['shape:F', 'shape:note'], hidden: true },
  ])
  const scene = createExportScene(snapshot)
  assert.deepEqual(scene.shapes.map(shape => shape.id).sort(), ['shape:clear', 'shape:img'])
  const bounds = exportBounds(scene, 'geometry')
  assert.ok(bounds.x + bounds.w < 1000 && bounds.y + bounds.h < 1000, '藏起的画框不撑大范围')
  assert.ok(createExportScene(snapshot, { ids: ['shape:F'] }).included.has('shape:F'), '点名要导的照旧处理')
  assert.ok(!annotationPlan(snapshot, 'shape:img').ids.includes('shape:note'))
})
