import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { UiRoot } from '../ui/kit/index.js'
import { MediaToolbar } from '../ui/media-toolbar.js'
import { chosenBox } from '../ui/context-toolbar.js'
import { createImageGallery } from './renderer-preview/image-fixtures.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { createVideoFixture } from './renderer-preview/video-fixtures.js'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #443: the toolbar over a chosen image, video, web page or film, drawn once (before it is measured and
// placed, which the native checks image-toolbar, video-toolbar and page-toolbar hold to the old one's
// readings, with keys and focus).
async function setup(snapshot = createImageGallery().snapshot) {
  let time = 0
  const transport = memoryTransport(snapshot)
  const session = await createEditorSession({ actor: 'ui-image-toolbar', transport })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  const input = value => interaction.dispatch({ time: ++time, ...value })
  const click = async (x, y, extra = {}) => {
    await input({ type: 'pointer_down', point: { x, y }, button: 0, buttons: 1, ...extra })
    await input({ type: 'pointer_up', point: { x, y }, button: 0, buttons: 0, ...extra })
  }
  const draw = (media = quiet) => renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(MediaToolbar, { interaction, media, onError() {} })))
  return { session, interaction, click, draw, close: () => { interaction.dispose(); session.dispose() } }
}
// What the host hands the toolbar: its exports, none of them under way (export-jobs.js, #907).
const quiet = { exports: { of: () => null } }
// What is drawn with no toolbar.
const none = '<div class="ui-root" data-canvas-theme="light"></div>'
const ids = markup => [...markup.matchAll(/data-testid="([^"]+)"/g)].map(([, id]) => id)
const labels = markup => [...markup.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map(([, label]) => label)

test('选中一张图片：一条「图片」工具条，替换、裁剪、下载原图、替代文本（图标是一个「文」）；先量好大小再摆', async () => {
  const f = await setup()
  try {
    assert.equal(f.draw(), none)
    await f.click(220, 210)
    const bar = f.draw()
    assert.match(bar, /<div role="toolbar" aria-label="图片" data-testid="image-toolbar" data-measuring="true" class="ui-menu ui-context-toolbar">/)
    assert.deepEqual(ids(bar), [
      'image-toolbar', 'tool.image-replace', 'tool.image-crop', 'tool.image-download', 'tool.image-alt-text',
      'tool.cowart-annotation-edit', 'tool.cowart-annotation-html',
    ])
    assert.deepEqual(labels(bar), ['替换', '裁剪', '下载原图', '替代文本', '按标注修改', '按标注生成网页'])
    assert.match(bar, /<span class="ui-image-alt-mark" aria-hidden="true">文<\/span>/)
    assert.doesNotMatch(bar, /disabled/)
    assert.equal([...bar.matchAll(/<button[^>]*tabindex="-1"/g)].length, 6, 'Tab 不停在工具条的按钮上，同旧版（Tab 在形状之间走）')
    // The two annotation buttons (#443): an icon and its name after it, each its kind and status.
    for (const [kind, name] of [['edit', '按标注修改'], ['html', '按标注生成网页']]) {
      const button = new RegExp(`<button[^>]*data-kind="${kind}" data-status="idle"[^>]*class="ui-button ui-tool-labelled ui-annotation"[^>]*>` +
        `<span class="ui-icon ui-icon-small"[^>]*></span><span class="ui-annotation-name">${name}</span></button>`)
      assert.match(bar, button)
    }
  } finally { f.close() }
})

test('裁剪中：缩放滑块、纵横比、一条竖线和确定；写描述时：描述框（是正在写的那段）和确定', async () => {
  const f = await setup()
  try {
    await f.click(220, 210)
    f.interaction.cropImage({ type: 'start' })
    const crop = f.draw()
    assert.deepEqual(ids(crop), ['image-toolbar', 'tool.image-zoom', 'tool.image-aspect-ratio', 'tool.image-crop-confirm'])
    assert.match(crop, /<div class="ui-crop-zoom-box"><span[^>]*class="ui-slider ui-crop-zoom" data-testid="tool.image-zoom"/)
    assert.match(crop, /role="slider" aria-label="缩放" aria-valuemin="0" aria-valuemax="100"/)
    assert.match(crop, /class="ui-button ui-crop-confirm"/, '确定前面的竖线是它自己的左边')
    assert.match(crop, /class="ui-button ui-crop-aspect"[^>]*><span class="ui-icon"/, '纵横比的图标是整个大小')
    assert.deepEqual(labels(crop), ['纵横比', '确定'])
    await f.interaction.cropImage({ type: 'finish' })
    f.interaction.imageAlt({ type: 'start' })
    f.interaction.imageAlt({ type: 'update', text: '一张网格' })
    const alt = f.draw()
    assert.deepEqual(ids(alt), ['image-toolbar', 'media-toolbar.alt-text-input', 'tool.media-alt-text-confirm'])
    assert.match(alt, /<div class="ui-image-alt"><input class="ui-image-alt-field"[^>]*placeholder="描述这张图片…" aria-label="替代文本" value="一张网格"\/><\/div>/)
    assert.deepEqual(labels(alt), ['确定'])
  } finally { f.close() }
})

test('锁着的图片（右键选中）没有工具条；图片没有原图文件时「下载原图」变灰', async () => {
  const f = await setup()
  try {
    await f.click(220, 210)
    await f.interaction.runAction('toggle-lock')
    await f.click(220, 210, { button: 2, buttons: 2 })
    assert.equal(f.interaction.state.get().selectedIds[0], 'shape:image-0')
    assert.equal(f.draw(), none)
    await f.interaction.runAction('toggle-lock')
    await f.click(220, 210)
    const asset = f.session.store.get(f.session.store.get('shape:image-0').props.assetId)
    f.session.store.put([{ ...asset, props: { ...asset.props, src: '' } }])
    assert.match(f.draw(), /data-testid="tool.image-download"[^>]*disabled=""|disabled=""[^>]*data-testid="tool.image-download"/)
  } finally { f.close() }
})

test('选中一段视频：一条「视频」工具条，替换、下载原图、替代文本，和旧版的测试编号一样；写描述时同图片，只是提示的字', async () => {
  const f = await setup(createVideoFixture().snapshot)
  try {
    await f.click(260, 190)
    const bar = f.draw()
    assert.match(bar, /<div role="toolbar" aria-label="视频" data-testid="video-toolbar" data-measuring="true" class="ui-menu ui-context-toolbar">/)
    assert.deepEqual(ids(bar), ['video-toolbar', 'tool.video-replace', 'tool.video-download', 'tool.video-alt-text'])
    assert.deepEqual(labels(bar), ['替换', '下载原图', '替代文本'])
    assert.equal([...bar.matchAll(/<button[^>]*tabindex="-1"/g)].length, 3, 'Tab 不停在工具条的按钮上，同旧版')
    assert.doesNotMatch(bar, /disabled|ui-image-alt-mark/)
    f.interaction.imageAlt({ type: 'start' })
    const alt = f.draw()
    assert.deepEqual(ids(alt), ['video-toolbar', 'media-toolbar.alt-text-input', 'tool.media-alt-text-confirm'])
    assert.match(alt, /placeholder="描述这段视频…" aria-label="替代文本" value=""/)
  } finally { f.close() }
})

test('选中生成的网页或影片：「AI 网页工具栏」「AI 影片工具栏」，「导出」（开菜单）和「编辑文本」，网页再加「按标注修改」「按标注生图」，测试编号同旧版；不在 Tab 的顺序里', async () => {
  const page = (id, x, meta = {}) => ({ type: 'create_shape', id, shapeType: 'embed', x, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true, ...meta } })
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [page('shape:web', 100), page('shape:film', 600, { cowartFilm: true })])
  const f = await setup(snapshot)
  try {
    for (const [point, name, id] of [[[250, 700], 'AI 网页工具栏', 'web'], [[750, 700], 'AI 影片工具栏', 'film']]) {
      await f.click(...point)
      const bar = f.draw()
      assert.match(bar, new RegExp(`<div role="toolbar" aria-label="${name}" data-testid="${id}-toolbar"`))
      const web = id === 'web'
      assert.deepEqual(ids(bar), [
        `${id}-toolbar`, `tool.cowart-export-html-shape:${id}`, 'tool.cowart-html-draft-dom-edit',
        ...web ? ['tool.cowart-html-draft-edit', 'tool.cowart-html-draft-image'] : [],
      ])
      assert.deepEqual(labels(bar), ['导出', '编辑文本', ...web ? ['按标注修改', '按标注生图'] : []])
      assert.match(bar, /<button[^>]*aria-haspopup="menu"[^>]*>/)
      assert.match(bar, /<button[^>]*tabindex="-1"[^>]*data-status="idle"|<button[^>]*data-status="idle"[^>]*tabindex="-1"/)
      assert.match(bar, /<span class="ui-export-name">导出<\/span><span class="ui-export-chevron">/)
      if (!web) continue
      // The web page's two annotation buttons (#443 part 4c): a highlighter and an image with a plus, as the
      // old one's, each its kind, out of the order of Tab.
      for (const [kind, name, path] of [['page-edit', '按标注修改', 'm9%2011-6%206v3h9l3-3'], ['page-image', '按标注生图', 'M16%205h6']]) {
        const button = bar.match(new RegExp(`<button[^>]*data-kind="${kind}"[^>]*>.*?</button>`))[0]
        for (const part of [/data-status="idle"/, /tabindex="-1"/, /class="ui-button ui-tool-labelled ui-annotation"/]) assert.match(button, part)
        assert.ok(button.includes(`%3Cpath%20d%3D%22${path}%22`), kind)
        assert.ok(button.endsWith(`<span class="ui-annotation-name">${name}</span></button>`), kind)
      }
    }
  } finally { f.close() }
})

// #907: the export is the host's; its button only says how it goes.
test('导出按钮照宿主记的说：正在导出（点不了）、影片渲染到几成、导出完成、失败和原因', async () => {
  const film = { type: 'create_shape', id: 'shape:film', shapeType: 'embed', x: 100, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true, cowartFilm: true } }
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [film])
  const f = await setup(snapshot), asked = []
  let job = null
  const bar = () => f.draw({ exports: { of: id => (asked.push(id), job) } })
  const button = markup => markup.match(/<button[^>]*data-testid="tool.cowart-export-html-shape:film"[^>]*>.*?<\/button>/)[0]
  const name = markup => button(markup).match(/<span class="ui-export-name">([^<]*)<\/span>/)[1]
  try {
    await f.click(250, 700)
    job = { status: 'sending', progress: null }
    assert.deepEqual([name(bar()), /data-status="sending"/.test(button(bar())), /disabled=""/.test(button(bar()))], ['正在导出', true, true])
    assert.equal(asked[0], 'shape:film')
    job = { status: 'sending', progress: 0.456 }
    assert.equal(name(bar()), '正在渲染影片 46%')
    job = { status: 'sent', online: [] }
    assert.match(button(bar()), /aria-label="导出完成"/)
    job = { status: 'error', failure: new Error('磁盘满了') }
    assert.match(bar(), /<div class="ui-export-failure" role="alert">磁盘满了<\/div>/)
    job = { status: 'error', failure: null }
    assert.match(bar(), /role="alert">导出失败，请重试<\/div>/)
  } finally { f.close() }
})

// #443 part 5: a slide set's toolbar, with 导出 (its own test id, as the old one's), greyed while the set
// has no pages; a locked set's too. 演示幻灯片 (#447) after it, there with no pages too, opening its show.
test('选中 AI 幻灯片：工具栏上「导出」（开菜单）「演示幻灯片」「按标注修改」，测试编号同旧版；没有页时导出变灰、没有按标注修改；锁着的也有', async () => {
  const frame = (id, x) => ({ type: 'create_shape', id, shapeType: 'frame', x, y: 600, props: { w: 500, h: 200 }, meta: { cowartAiSlides: true } })
  const page = { type: 'create_shape', id: 'shape:page', shapeType: 'image', parentId: 'shape:deck', x: 20, y: 20,
    props: { w: 200, h: 120, assetId: 'asset:image-grid' } }
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [frame('shape:deck', 100), frame('shape:empty', 900), page])
  const f = await setup(snapshot)
  const trigger = bar => bar.match(/<button[^>]*data-testid="tool.cowart-export-slides-[^"]+"[^>]*>/)[0]
  try {
    await f.click(110, 595)
    const bar = f.draw()
    assert.match(bar, /<div role="toolbar" aria-label="AI 幻灯片工具栏" data-testid="slides-toolbar"/)
    const edit = ['slides-toolbar', 'tool.cowart-export-slides-shape:deck', 'tool.cowart-slides-present', 'tool.cowart-slides-annotation-edit']
    assert.deepEqual([ids(bar), labels(bar)], [edit, ['导出', '演示幻灯片', '按标注修改']])
    const present = bar.match(/<button[^>]*data-testid="tool.cowart-slides-present"[^>]*>.*?<\/button>/)[0]
    for (const part of [/tabindex="-1"/, /class="ui-button ui-tool-labelled ui-slides-present"/, /ui-icon-unmasked/]) assert.match(present, part)
    assert.ok(present.endsWith('<span class="ui-annotation-name">演示幻灯片</span></button>'))
    assert.match(trigger(bar), /aria-haspopup="menu"/)
    assert.doesNotMatch(trigger(bar), /disabled/)
    // 按标注修改 (#443 part 5b): a highlighter, as the web page's, its kind, out of the order of Tab.
    const button = bar.match(/<button[^>]*data-kind="slides-edit"[^>]*>.*?<\/button>/)[0]
    for (const part of [/data-status="idle"/, /tabindex="-1"/, /class="ui-button ui-tool-labelled ui-annotation"/]) assert.match(button, part)
    assert.ok(button.includes('%3Cpath%20d%3D%22m9%2011-6%206v3h9l3-3%22'))
    assert.ok(button.endsWith('<span class="ui-annotation-name">按标注修改</span></button>'))
    await f.click(910, 595)
    assert.match(trigger(f.draw()), /disabled=""/, '没有页')
    assert.deepEqual(ids(f.draw()), ['slides-toolbar', 'tool.cowart-export-slides-shape:empty', 'tool.cowart-slides-present'], '没有页就没有按标注修改，同旧版')
    await f.session.commitCommands([{ type: 'update', id: 'shape:deck', changes: { isLocked: true } }])
    f.interaction.select('clear')
    await f.interaction.dispatch({ time: 1e6, type: 'pointer_down', point: { x: 110, y: 595 }, button: 2, buttons: 2 })
    await f.interaction.dispatch({ time: 1e6 + 1, type: 'pointer_up', point: { x: 110, y: 595 }, button: 2, buttons: 0 })
    assert.deepEqual(ids(f.draw()), edit, '锁着、右键选中')
  } finally { f.close() }
})

// #443 part 4b: while a page's words are edited, 完成编辑 alone, with a tick, as the old one's; a press
// on it does not end the editing before it saves.
test('编辑网页文字时：工具条只有「完成编辑」（勾），点它不会先结束编辑；编辑文本是「T」', async () => {
  const page = { type: 'create_shape', id: 'shape:web', shapeType: 'embed', x: 100, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true } }
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [page])
  const f = await setup(snapshot)
  try {
    await f.click(250, 700)
    const button = markup => markup.match(/<button[^>]*data-testid="tool.cowart-html-draft-dom-edit"[^>]*>.*?<\/button>/)[0]
    const start = button(f.draw())
    assert.match(start, /%3Cpath%20d%3D%22M12%204v16%22/)
    assert.match(start, /<span class="ui-page-edit-name">编辑文本<\/span>/)
    assert.doesNotMatch(start, /data-embed-action/)
    assert.equal(f.interaction.embed({ type: 'interact', id: 'shape:web' }), true)
    const bar = f.draw()
    assert.deepEqual([ids(bar), labels(bar)], [['web-toolbar', 'tool.cowart-html-draft-dom-edit'], ['完成编辑']])
    const done = button(bar)
    assert.match(done, /data-embed-action="finish-interaction"/)
    assert.match(done, /%3Cpath%20d%3D%22M20%206%209%2017l-5-5%22/)
    assert.match(done, /<span class="ui-page-edit-name">完成编辑<\/span>/)
    assert.match(done, /tabindex="0"/, '编辑时它在 Tab 的顺序里，同旧版')
  } finally { f.close() }
})

test('工具条跟着选中框（裁剪时跟着裁剪框）在屏幕上的位置；拖动、缩放、旋转中、没有选中框时不出现，用它的滑块缩放取景时留着', () => {
  const camera = { x: 10, y: 20, z: 2 }, bounds = { x: 0, y: 0, w: 100, h: 50 }
  const state = (mode, kind = 'selection') => ({ mode, camera, overlays: kind ? [{ kind, bounds, rotation: 0 }] : [] })
  assert.deepEqual(chosenBox(state('idle')), { x: 20, y: 40, w: 200, h: 100 })
  assert.deepEqual(chosenBox(state('cropping', 'crop')), { x: 20, y: 40, w: 200, h: 100 })
  assert.deepEqual(chosenBox(state('crop-zooming', 'crop')), { x: 20, y: 40, w: 200, h: 100 }, '用工具条上的滑块缩放时，工具条（连同滑块）留着')
  for (const mode of ['dragging', 'resizing', 'rotating', 'crop-moving', 'crop-resizing']) assert.equal(chosenBox(state(mode)), null, mode)
  assert.equal(chosenBox(state('idle', null)), null)
  assert.equal(chosenBox(state('idle', 'brush')), null)
})

test('界面语言是英文时，图片工具条的名字和按钮都是英文，没有一个中文字（#538）', async () => {
  const f = await setup()
  try {
    await f.click(220, 210)
    const bar = drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' }, h(MediaToolbar, { interaction: f.interaction, media: quiet, onError() {} })))
    noChinese(bar)
    assert.match(bar, /role="toolbar" aria-label="Image"/)
    for (const name of ['Replace', 'Crop', 'Download Original', 'Alt Text', 'Edit by Annotations']) {
      assert.ok(labels(bar).some(label => label.startsWith(name)), name)
    }
  } finally { f.close() }
})

test('界面语言是英文时，裁剪、替代文本、视频、网页、影片、幻灯片的工具条也都是英文，没有一个中文字（#538）', async () => {
  const english = f => drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' }, h(MediaToolbar, { interaction: f.interaction, media: quiet, onError() {} })))
  const image = await setup()
  try {
    await image.click(220, 210)
    image.interaction.cropImage({ type: 'start' })
    const crop = english(image)
    noChinese(crop)
    assert.match(crop, /role="slider" aria-label="Zoom"/)
    assert.match(crop, /class="ui-button ui-crop-confirm" aria-label="Done"/)
  } finally { image.close() }
  const video = await setup(createVideoFixture().snapshot)
  try {
    await video.click(260, 190)
    const bar = english(video)
    noChinese(bar)
    assert.deepEqual(labels(bar), ['Replace', 'Download Original', 'Alt Text'])
    video.interaction.imageAlt({ type: 'start' })
    const alt = english(video)
    noChinese(alt)
    assert.match(alt, /placeholder="Describe this video…" aria-label="Alt Text"/)
  } finally { video.close() }
  const page = (id, x, meta = {}) => ({ type: 'create_shape', id, shapeType: 'embed', x, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
    meta: { cowartHtmlDraft: true, ...meta } })
  const frame = (id, x) => ({ type: 'create_shape', id, shapeType: 'frame', x, y: 900, props: { w: 500, h: 200 }, meta: { cowartAiSlides: true } })
  const slide = { type: 'create_shape', id: 'shape:page', shapeType: 'image', parentId: 'shape:deck', x: 20, y: 20,
    props: { w: 200, h: 120, assetId: 'asset:image-grid' } }
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [page('shape:web', 100), page('shape:film', 600, { cowartFilm: true }),
    frame('shape:deck', 100), slide])
  const made = await setup(snapshot)
  try {
    for (const [point, name, more] of [[[250, 700], 'AI Web Page Toolbar', ['Edit by Annotations', 'Make Image from Annotations']],
      [[750, 700], 'AI Film Toolbar', []], [[110, 895], 'AI Slides Toolbar', null]]) {
      await made.click(...point)
      const bar = english(made)
      noChinese(bar)
      assert.match(bar, new RegExp(`role="toolbar" aria-label="${name}"`))
      assert.match(bar, /<span class="ui-export-name">Export<\/span>/)
      assert.deepEqual(labels(bar).slice(1), more ? ['Edit Text', ...more] : ['Present Slides', 'Edit by Annotations'])
    }
  } finally { made.close() }
})
