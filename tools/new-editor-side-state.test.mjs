import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { describeSelection } from '../src/new-editor/selection-description.js'
import { keepSideState, readSavedView, openingCamera } from '../src/new-editor/side-state.js'

// #396: the selection and view the new editor saves beside the board, as the old app does.
const settle = () => new Promise(resolve => setImmediate(resolve))
const frame = (id, meta) => ({ id, typeName: 'shape', type: 'frame', parentId: 'page:page', x: 1, y: 2, rotation: 0, meta, props: { w: 10, h: 10 } })
const embed = (id, url, meta = {}) => ({ id, typeName: 'shape', type: 'embed', parentId: 'page:page', x: 0, y: 0, rotation: 0, meta, props: { url } })
const image = {
  id: 'shape:img', typeName: 'shape', type: 'image', parentId: 'page:page', x: 5, y: 6, rotation: 0.5, meta: {}, props: { assetId: 'asset:a', w: 4 },
}
const asset = {
  id: 'asset:a', typeName: 'asset', type: 'image', props: { name: 'a.png', src: '/c/b/assets/a.png', w: 4, h: 3, mimeType: 'image/png', fileSize: 9 },
}

test('选中的描述和旧版逐项一样：图片带资源，AI 占位、影片、幻灯片、生成网页各自认得出，找不到的给空', () => {
  const records = Object.fromEntries([
    image, asset, frame('shape:ai', { cowartAiImageHolder: true }), frame('shape:film', { cowartAiDraftHolder: true, cowartAiFilmHolder: true }),
    frame('shape:slides', { cowartAiSlides: true }), embed('shape:html', 'http://cowart.local/c/b/assets/page.html'),
    embed('shape:data', 'data:text/html;charset=utf-8,<p>'), embed('shape:movie', 'https://x.test/', { cowartHtmlDraft: true, cowartFilm: true }),
    embed('shape:web', 'https://example.com/'), frame('shape:fake', { cowartFilm: true, cowartAiFilmHolder: true }),
    embed('shape:local', '/page-assets/p.htm?x=1'), embed('shape:png', '/assets/p.png'), embed('shape:away', 'http://cowart.local/other/p.html'),
  ].map(record => [record.id, record]))
  const ids = ['shape:img', 'shape:ai', 'shape:film', 'shape:slides', 'shape:html', 'shape:data', 'shape:movie', 'shape:web', 'shape:fake',
    'shape:local', 'shape:png', 'shape:away', 'shape:gone']
  const { selectedShapes } = describeSelection(ids, id => records[id])
  assert.deepEqual(selectedShapes[0], {
    id: 'shape:img', type: 'image', parentId: 'page:page', x: 5, y: 6, rotation: 0.5, meta: {}, isAiImageHolder: false, isAiDraftHolder: false,
    isAiFilmHolder: false, isFilm: false, isAiSlides: false, isHtmlDraft: false, props: { assetId: 'asset:a', w: 4 },
    asset: { id: 'asset:a', type: 'image', name: 'a.png', src: '/c/b/assets/a.png', w: 4, h: 3, mimeType: 'image/png', fileSize: 9 },
  })
  const flags = ['isAiImageHolder', 'isAiDraftHolder', 'isAiFilmHolder', 'isFilm', 'isAiSlides', 'isHtmlDraft']
  assert.deepEqual(Object.fromEntries(selectedShapes.slice(1).map(item => [item.id, flags.filter(flag => item[flag])])), {
    'shape:ai': ['isAiImageHolder'], 'shape:film': ['isAiDraftHolder', 'isAiFilmHolder'], 'shape:slides': ['isAiSlides'],
    'shape:html': ['isHtmlDraft'], 'shape:data': ['isHtmlDraft'], 'shape:movie': ['isFilm', 'isHtmlDraft'], 'shape:web': [],
    'shape:fake': [], 'shape:local': ['isHtmlDraft'], 'shape:png': [], 'shape:away': [], 'shape:gone': [],
  })
  assert.deepEqual(selectedShapes.at(-1), {
    id: 'shape:gone', type: null, parentId: null, x: null, y: null, rotation: null, meta: null, isAiImageHolder: false, isAiDraftHolder: false,
    isAiFilmHolder: false, isFilm: false, isAiSlides: false, isHtmlDraft: false, props: null, asset: null,
  })
})

// A board with the image and a frame, an interaction whose selection and camera the test sets,
// and a service that notes every save (fails while `failing` is set, waits while `hold` is).
function harness(t, options = {}) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const records = { [image.id]: image, [asset.id]: asset, 'shape:f': frame('shape:f', {}) }
  let state = { selectedIds: [], camera: { x: 0, y: 0, z: 1 } }
  const saves = [], heard = [], service = { failing: false, hold: null }
  const save = kind => async value => {
    if (service.hold) await service.hold
    if (service.failing) throw new Error('没有回应')
    saves.push([kind, value])
  }
  const side = keepSideState({
    interaction: { state: { get: () => state } }, store: { get: id => records[id] }, pageId: 'page:page', ...options,
    channel: { saveSelection: save('selection'), saveView: save('view') },
    onStatus: (kind, error) => heard.push(error ? [kind, error.message] : [kind, 'ok']),
  })
  t.after(side.stop)
  const tick = async ms => { t.mock.timers.tick(ms); await settle() }
  return { records, saves, heard, service, stop: side.stop, saveNow: side.saveNow, tick, set: patch => { state = { ...state, ...patch } } }
}
const brief = saves => saves.map(([kind, value]) => [kind, kind === 'view' ? value.camera : value.selectedShapes.map(item => item.id)])

test('打开时马上存一次选中、100 毫秒后存一次视角；之后选中每 250 毫秒、视角每 500 毫秒查一次，变了才存', async t => {
  const side = harness(t)
  await settle()
  assert.deepEqual(brief(side.saves), [['selection', []]])
  await side.tick(100)
  assert.deepEqual(brief(side.saves).at(-1), ['view', { x: 0, y: 0, z: 1 }])
  assert.equal(side.saves.at(-1)[1].version, 1)
  assert.equal(side.saves.at(-1)[1].currentPageId, 'page:page')
  assert.ok(typeof side.saves.at(-1)[1].updatedAt === 'string')
  await side.tick(1000)
  assert.equal(side.saves.length, 2, '没变就不存')
  // Checked on a fixed beat from opening, as the old app polls: saved by the next check.
  side.set({ selectedIds: ['shape:img'] })
  await settle()
  assert.equal(side.saves.length, 2)
  await side.tick(250)
  assert.deepEqual(brief(side.saves).at(-1), ['selection', ['shape:img']])
  side.set({ camera: { x: -40, y: 10, z: 0.5 } })
  await side.tick(500)
  assert.deepEqual(brief(side.saves).at(-1), ['view', { x: -40, y: 10, z: 0.5 }])
  // The selected image moves: its record is replaced, so the description is made again.
  side.records[image.id] = { ...image, x: 99 }
  await side.tick(250)
  assert.equal(side.saves.at(-1)[1].selectedShapes[0].x, 99)
  assert.equal(side.saves.length, 5)
  assert.deepEqual(side.heard, [], '都存上了，没什么要说')
})

test('存的时候又变了：这次存完马上存最新的；存不上只报一次，下次检查再存，存上了提示就收起', async t => {
  const side = harness(t)
  await side.tick(100)
  let release
  side.service.hold = new Promise(resolve => { release = resolve })
  side.set({ selectedIds: ['shape:f'] })
  await side.tick(250)
  side.set({ selectedIds: ['shape:img'] })
  await side.tick(250)
  side.service.hold = null
  release()
  await settle()
  assert.deepEqual(brief(side.saves).slice(2), [['selection', ['shape:f']], ['selection', ['shape:img']]])
  side.service.failing = true
  side.set({ camera: { x: 5, y: 5, z: 2 } })
  await side.tick(2000)
  assert.deepEqual(side.heard, [['view', '视角尚未保存：没有回应']], '服务一直不答复，每次都一样失败，只说一次')
  side.service.failing = false
  await side.tick(500)
  assert.deepEqual(brief(side.saves).at(-1), ['view', { x: 5, y: 5, z: 2 }])
  assert.deepEqual(side.heard.at(-1), ['view', 'ok'])
  // The 「重试保存」 button (#397) checks both at once, not at their next beats.
  side.set({ selectedIds: ['shape:f'], camera: { x: 6, y: 6, z: 2 } })
  side.saveNow()
  await settle()
  assert.deepEqual(brief(side.saves).slice(-2), [['selection', ['shape:f']], ['view', { x: 6, y: 6, z: 2 }]])
})

test('存不上之后又回到上次存上的样子：没有没存的了，提示收起，不必再存', async t => {
  const side = harness(t)
  await side.tick(100)
  const count = side.saves.length
  side.service.failing = true
  side.set({ selectedIds: ['shape:f'] })
  await side.tick(250)
  assert.deepEqual(side.heard, [['selection', '选择状态尚未保存：没有回应']])
  side.set({ selectedIds: [] })
  await side.tick(250)
  assert.deepEqual(side.heard.at(-1), ['selection', 'ok'])
  assert.equal(side.saves.length, count)
})

test('停下时视角变了就再存一次（旧版收起编辑器时也存），其余不再存；读不出存下的视角时，视角不动就不覆盖它', async t => {
  const side = harness(t)
  await side.tick(100)
  const count = side.saves.length
  side.set({ camera: { x: 7, y: 8, z: 1 } })
  side.stop()
  await settle()
  assert.deepEqual(brief(side.saves.slice(count)), [['view', { x: 7, y: 8, z: 1 }]])
  side.set({ selectedIds: ['shape:f'], camera: { x: 1, y: 1, z: 1 } })
  await side.tick(2000)
  side.stop()
  await settle()
  assert.equal(side.saves.length, count + 1, '停过了，再停也不再存')
  t.mock.timers.reset()

  const kept = harness(t, { keepView: true })
  await kept.tick(1000)
  assert.deepEqual(brief(kept.saves), [['selection', []]], '起始视角不写过存下的视角')
  kept.set({ camera: { x: 0, y: -50, z: 1 } })
  await kept.tick(500)
  assert.deepEqual(brief(kept.saves).at(-1), ['view', { x: 0, y: -50, z: 1 }], '动过视角就照常存')
})

test('打开时用存下的视角：要是这一页、坐标有限、缩放大于零，不然用起始视角；读不出来照样打开', async () => {
  const saved = camera => ({ view: { version: 1, currentPageId: 'page:page', camera }, unread: false })
  const start = { x: 0, y: 0, z: 1 }
  assert.deepEqual(openingCamera(saved({ x: -10, y: 20, z: 0.5 }), 'page:page'), { x: -10, y: 20, z: 0.5 })
  assert.deepEqual(openingCamera(saved({ x: -10, y: 20, z: 0.5 }), 'page:other'), start)
  assert.deepEqual(openingCamera(saved({ x: Number.NaN, y: 0, z: 1 }), 'page:page'), start)
  assert.deepEqual(openingCamera(saved({ x: '1', y: 0, z: 1 }), 'page:page'), start)
  assert.deepEqual(openingCamera(saved({ x: 0, y: 0, z: 0 }), 'page:page'), start)
  assert.deepEqual(openingCamera(saved(null), 'page:page'), start)
  assert.deepEqual(openingCamera({ view: null, unread: false }, 'page:page'), start)
  const view = { version: 1, currentPageId: 'page:page', camera: { x: 1, y: 2, z: 3 } }
  assert.deepEqual(await readSavedView({ readView: async () => view }), { view, unread: false })
  assert.deepEqual(await readSavedView({ readView: async () => { throw new Error('没有回应') } }), { view: null, unread: true })
})
