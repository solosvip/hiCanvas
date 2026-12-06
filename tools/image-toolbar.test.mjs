import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { createImageGallery } from './renderer-preview/image-fixtures.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { createVideoFixture } from './renderer-preview/video-fixtures.js'

// #443: what the toolbar over a chosen image or video is told by the editing layer.
async function setup(snapshot = createImageGallery().snapshot) {
  let time = 0
  const focused = []
  const transport = memoryTransport(snapshot)
  const session = await createEditorSession({ actor: 'image-toolbar', transport })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false, onRequestFocus: target => focused.push(target) })
  const input = value => interaction.dispatch({ time: ++time, ...value })
  const click = async (x, y, extra = {}) => {
    await input({ type: 'pointer_down', point: { x, y }, button: 0, buttons: 1, ...extra })
    await input({ type: 'pointer_up', point: { x, y }, button: 0, buttons: 0, ...extra })
  }
  return { session, interaction, input, click, focused, bar: () => interaction.getMediaToolbar(), close: () => { interaction.dispose(); session.dispose() } }
}

test('选中一张图片：工具条拿到它、能不能改、原图文件；没选、选了两样、换了工具、编辑文字时没有', async () => {
  const f = await setup()
  try {
    assert.equal(f.bar(), null)
    await f.click(220, 210)
    assert.deepEqual(f.bar(), {
      id: 'shape:image-0', kind: 'image', editable: true, cropping: false, aspect: null, alt: null,
      file: { src: f.session.store.get('asset:image-grid').props.src, name: 'Synthetic grid', mimeType: 'image/svg+xml' },
    })
    assert.ok(Object.isFrozen(f.bar()) && Object.isFrozen(f.bar().file))
    await f.click(520, 210, { shiftKey: true })
    assert.equal(f.interaction.state.get().selectedIds.length, 2)
    assert.equal(f.bar(), null)
    await f.click(220, 210)
    f.interaction.setTool('hand')
    assert.equal(f.bar(), null)
  } finally { f.close() }
})

test('裁剪中照实说（连同框现在是哪种比例）、写描述时照实说，描述是正在写的那段；锁着的图片（右键选中）不能改', async () => {
  const f = await setup()
  try {
    await f.click(220, 210)
    f.interaction.cropImage({ type: 'start' })
    assert.deepEqual([f.bar().cropping, f.bar().aspect], [true, 'original'])
    for (const preset of ['square', 'circle', 'landscape', 'portrait', 'wide', 'original']) {
      await f.interaction.cropImage({ type: 'aspect', preset })
      assert.equal(f.bar().aspect, preset, `裁成${preset}以后照实说`)
    }
    await f.interaction.cropImage({ type: 'zoom_begin' })
    f.interaction.cropImage({ type: 'zoom', value: 40 })
    await f.interaction.cropImage({ type: 'zoom_end' })
    assert.equal(f.bar().aspect, 'original', '放大取景不改比例')
    assert.ok(Math.abs(f.interaction.state.get().cropZoom - 40) < 1e-9, '滑块读回来还是放大到的那一格（按旧版的曲线换算来回一致）')
    await f.interaction.cropImage({ type: 'finish' })
    assert.deepEqual([f.bar().cropping, f.focused], [false, []])
    // Esc in the proportions' menu ends it too and hands the keys to the board, as the old one.
    f.interaction.cropImage({ type: 'start' })
    await f.interaction.cropImage({ type: 'finish', toBoard: true })
    assert.deepEqual([f.bar().cropping, f.focused], [false, ['canvas']])
    f.interaction.imageAlt({ type: 'start' })
    assert.equal(f.bar().alt, '')
    f.interaction.imageAlt({ type: 'update', text: '一张网格' })
    assert.equal(f.bar().alt, '一张网格')
    f.interaction.imageAlt({ type: 'cancel' })
    assert.equal(f.bar().alt, null)
    // Locked, it is let go; pressed with the right button it is chosen again for the menu (#482).
    await f.interaction.runAction('toggle-lock')
    assert.equal(f.bar(), null)
    await f.click(220, 210, { button: 2, buttons: 2 })
    assert.equal(f.bar().editable, false)
  } finally { f.close() }
})

test('选中一段视频：工具条拿到它（视频）、原图文件，不能裁剪；描述照图片的写法写进它；用它自己的播放控件时（双击）没有，Esc 后回来', async () => {
  const f = await setup(createVideoFixture().snapshot)
  try {
    await f.click(260, 190)
    assert.deepEqual(f.bar(), {
      id: 'shape:video-0', kind: 'video', editable: true, cropping: false, aspect: null, alt: null,
      file: { src: f.session.store.get('asset:video-0').props.src, name: 'Synthetic colour grid', mimeType: 'video/mp4' },
    })
    assert.throws(() => f.interaction.cropImage({ type: 'start' }), /需要一张图片/)
    f.interaction.imageAlt({ type: 'start' })
    f.interaction.imageAlt({ type: 'update', text: '四色网格' })
    assert.equal(f.bar().alt, '四色网格')
    await f.interaction.imageAlt({ type: 'finish' })
    assert.deepEqual([f.bar().alt, f.session.store.get('shape:video-0').props.altText], [null, '四色网格'])
    assert.equal(f.interaction.videoInput({ type: 'start', id: 'shape:video-0' }), true)
    assert.equal(f.bar(), null)
    await f.interaction.dispatch({ time: 100, type: 'key_down', key: 'Escape', code: 'Escape' })
    assert.equal(f.bar()?.id, 'shape:video-0')
    // Locked, a video's description cannot be written either; other shapes have none.
    await f.interaction.runAction('toggle-lock')
    const write = id => executeCanvasCommands(f.session.store.getStoreSnapshot(), [{ type: 'set_image_alt_text', id, altText: 'x' }])
    assert.throws(() => write('shape:video-0'), /视频或其容器已锁定。/)
    assert.throws(() => write('shape:video-unrelated'), /需要一张图片或一段视频。/)
  } finally { f.close() }
})

// #443 part 4: a web page or a film hiCanvas made gets the toolbar too, with its kind; an embed of
// someone else's page does not; locked, it may not be changed.
test('选中一个生成的网页或影片：工具条拿到它和种类（web、film）；外部嵌入没有；锁着时不能改', async () => {
  const page = (id, x, meta = {}) => ({ type: 'create_shape', id, shapeType: 'embed', x, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: `/assets/${id.slice(6)}.html`, ...meta } })
  const outside = { type: 'create_shape', id: 'shape:outside', shapeType: 'embed', x: 1200, y: 600,
    props: { w: 300, h: 200, url: 'https://www.youtube.com/watch?v=abcdefghijk' } }
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [page('shape:web', 100), page('shape:film', 600, { cowartFilm: true }), outside])
  const f = await setup(snapshot)
  try {
    const empty = { cropping: false, aspect: null, alt: null, file: null, editing: false }
    await f.click(250, 700)
    assert.deepEqual(f.bar(), { id: 'shape:web', kind: 'web', editable: true, ...empty })
    await f.click(750, 700)
    assert.deepEqual(f.bar(), { id: 'shape:film', kind: 'film', editable: true, ...empty })
    await f.click(1350, 700)
    assert.equal(f.bar(), null, '外部嵌入没有')
    await f.session.commitCommands([{ type: 'update', id: 'shape:web', changes: { isLocked: true } }])
    f.interaction.select('clear')
    await f.click(250, 700)
    assert.equal(f.bar(), null, '锁着的点不中')
  } finally { f.close() }
})

// #443 part 4b: a double press on a page or film hiCanvas made, or 编辑文本, hands it the pointer and
// the keys so that its words are edited in place, as the old one's (2026-12-05); the toolbar is told.
// Esc with the board focused and a press on the board end it (the host saves after); a locked page
// cannot be edited.
test('双击生成的网页或影片、或按编辑文本：交给它编辑文字，工具条知道；Esc、点画板结束；锁着的不行', async () => {
  const page = (id, x, meta = {}) => ({ type: 'create_shape', id, shapeType: 'embed', x, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: `/assets/${id.slice(6)}.html`, ...meta } })
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [page('shape:web', 100), page('shape:film', 600, { cowartFilm: true })])
  const f = await setup(snapshot)
  const state = () => f.interaction.state.get()
  try {
    await f.click(250, 700); await f.click(250, 700)
    assert.equal(state().interactingEmbedId, 'shape:web', '双击网页')
    assert.equal(f.bar().editing, true)
    const [box] = state().overlays
    assert.deepEqual([box.kind, box.edges, box.handles.length], ['selection', false, 0], '工具条有框可靠，框看不见')
    await f.input({ type: 'key_down', key: 'Escape', code: 'Escape' })
    assert.deepEqual([state().interactingEmbedId, state().selectedIds, f.bar().editing], [null, ['shape:web'], false], 'Esc 结束，还选着')
    assert.equal(f.interaction.embed({ type: 'interact', id: 'shape:film' }), true, '编辑文本')
    assert.deepEqual([state().interactingEmbedId, state().selectedIds, f.bar().kind, f.bar().editing], ['shape:film', ['shape:film'], 'film', true])
    await f.click(1300, 300)
    assert.deepEqual([state().interactingEmbedId, state().selectedIds], [null, []], '点画板结束')
    await f.session.commitCommands([{ type: 'update', id: 'shape:web', changes: { isLocked: true } }])
    assert.equal(f.interaction.embed({ type: 'interact', id: 'shape:web' }), false, '锁着的不行')
  } finally { f.close() }
})

// #443 part 5: a slide set gets the toolbar too, with how many pages it holds (an image or a page hiCanvas
// made; a shape is not one); one without pages has none; locked and chosen with the right button, it
// still gets it (not to be changed), as the old one's, standing on a box nobody sees.
test('选中 AI 幻灯片：工具条拿到它、种类 slides 和页数；空的页数为 0；锁着用右键选中也有', async () => {
  const frame = (id, x) => ({ type: 'create_shape', id, shapeType: 'frame', x, y: 600, props: { w: 500, h: 200 }, meta: { cowartAiSlides: true } })
  const page = { type: 'create_shape', id: 'shape:page', shapeType: 'embed', parentId: 'shape:deck', x: 20, y: 20,
    props: { w: 200, h: 120, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: '/assets/page.html' } }
  const note = { type: 'create_shape', id: 'shape:note', shapeType: 'geo', parentId: 'shape:deck', x: 260, y: 20, props: { w: 100, h: 100 } }
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [frame('shape:deck', 100), frame('shape:empty', 900), page, note])
  const f = await setup(snapshot)
  const right = async (x, y) => {
    await f.input({ type: 'pointer_down', point: { x, y }, button: 2, buttons: 2 })
    await f.input({ type: 'pointer_up', point: { x, y }, button: 2, buttons: 0 })
  }
  try {
    const none = { cropping: false, aspect: null, alt: null, file: null, editing: false }
    await f.click(110, 595)
    assert.deepEqual(f.bar(), { id: 'shape:deck', kind: 'slides', editable: true, ...none, pages: 1 })
    await f.click(910, 595)
    assert.deepEqual(f.bar(), { id: 'shape:empty', kind: 'slides', editable: true, ...none, pages: 0 })
    await f.session.commitCommands([{ type: 'update', id: 'shape:deck', changes: { isLocked: true } }])
    f.interaction.select('clear')
    await right(110, 595)
    assert.deepEqual(f.bar(), { id: 'shape:deck', kind: 'slides', editable: false, ...none, pages: 1 })
    // Its box is kept for the toolbar to stand on, but nobody sees it: no edges, no handles.
    const [box] = f.interaction.state.get().overlays
    const { w, h } = f.session.store.get('shape:deck').props
    assert.deepEqual([box.kind, box.bounds, box.handles, box.edges], ['selection', { x: 100, y: 600, w, h }, [], false])
  } finally { f.close() }
})
