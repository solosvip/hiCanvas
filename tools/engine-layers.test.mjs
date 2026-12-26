import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands, describeEdit } from '../engine/index.js'
import { getShapePageBounds } from '../renderer/geometry.js'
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
