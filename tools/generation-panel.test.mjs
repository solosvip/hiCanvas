import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { UiLanguage } from '../ui/language.js'
import { GenerationPanel } from '../ui/generation-panel.js'
import { keysToPrompt, sends } from '../ui/generation-request.js'
import { placeGenerationPanel } from '../ui/generation-panel-place.js'
import { createImageGeneration, followSettingsModels } from '../src/new-editor/image-generation.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'
import { appError, describe } from '../src/app-language.js'

// #447: the panel under a chosen AI image frame. How it looks, where it stands and what it sends are held
// to the old one's readings by the native check generation-panel; here, what decides each of them.
const holder = { cowartAiImageHolder: true, cowartAiImageHolderVersion: 1 }
const ai = { type: 'create_shape', id: 'shape:ai', shapeType: 'frame', x: 100, y: 80, props: { w: 240, h: 320, name: 'AI 图片' }, meta: holder }
const plain = { type: 'create_shape', id: 'shape:plain', shapeType: 'frame', x: 600, y: 80, props: { w: 200, h: 200, name: 'Frame' } }
// Chosen as the keys choose them: the first in reading order (the AI frame, on the left), the one after it, all.
const choose = (f, ids) => {
  f.interaction.select('first')
  if (ids.length === 2) f.interaction.select('all')
  else if (ids[0] === 'shape:plain') f.interaction.select('next')
  assert.deepEqual(f.interaction.state.get().selectedIds, ids)
}
const models = { models: [{ id: 'a', name: 'Model A', apiKey: 'secret' }, { id: 'b', name: 'Model B' }], activeModelId: 'a' }

// The local service's stand-in: notes what is asked, answers as the real one.
function stand(f, { reading } = {}) {
  const calls = []
  return {
    calls,
    read: async () => { calls.push(['read']); return { revision: '7', snapshot: reading?.(f.current()) ?? f.current() } },
    imageModels: async () => { calls.push(['imageModels']); return models },
    selectImageModel: async id => { calls.push(['selectImageModel', id]); return { ...models, activeModelId: id } },
    submitImageJob: async body => { calls.push(['submitImageJob', body]); return { jobId: 'job' } },
  }
}
const page = f => Object.values(f.current().store).find(record => record.typeName === 'page').id
const settled = () => new Promise(resolve => setTimeout(resolve, 0))

test('只有单独选中一个 AI 图片框才有面板：它的大小、画板上的框和生成状态；普通画框、多选都没有', async () => {
  const f = await creationFixture({ commands: [ai, plain] })
  try {
    assert.equal(f.interaction.getGenerationPanel(), null)
    choose(f, ['shape:ai'])
    assert.deepEqual(f.interaction.getGenerationPanel(), {
      id: 'shape:ai', kind: 'image', w: 240, h: 320, bounds: { x: 100, y: 80, w: 240, h: 320 }, rotation: 0, generation: null, generating: false,
    })
    assert.ok(Object.isFrozen(f.interaction.getGenerationPanel()))
    choose(f, ['shape:ai', 'shape:plain'])
    assert.equal(f.interaction.getGenerationPanel(), null)
    choose(f, ['shape:plain'])
    assert.equal(f.interaction.getGenerationPanel(), null)
    await f.session.commitCommands([{ type: 'update', id: 'shape:ai', changes: { meta: { ...holder, hicanvasGeneration: { status: 'running' } } } }])
    choose(f, ['shape:ai'])
    assert.equal(f.interaction.getGenerationPanel().generating, true, '画板说它在生成，面板就不能再发')
  } finally { f.close() }
})

test('摆放同旧版：框宽的 2.6 倍、520 到 640 之间，框下 14、左右居中；出窗口就贴边，底下让开工具条', () => {
  const view = { w: 1440, h: 900 }
  // The old one's readings on the synthetic board (generation-panel-readings.json): shown, small.
  assert.deepEqual(placeGenerationPanel({ x: 820, y: 120, w: 240, h: 320 }, 336, view), { x: 628, y: 454, w: 624, most: 868 })
  assert.deepEqual(placeGenerationPanel({ x: 1300, y: 560, w: 100, h: 130 }, 336, view), { x: 904, y: 476, w: 520, most: 868 })
  assert.equal(placeGenerationPanel({ x: 0, y: 0, w: 1000, h: 100 }, 336, view).w, 640)
  assert.deepEqual(placeGenerationPanel({ x: -900, y: -900, w: 240, h: 320 }, 336, view), { x: 16, y: 16, w: 624, most: 868 })
  assert.deepEqual(placeGenerationPanel({ x: 100, y: 100, w: 240, h: 320 }, 336, { w: 400, h: 300 }), { x: 16, y: 16, w: 368, most: 268 }, '窗口太窄：两边各留 16')
})

test('发送：等画板存好，按服务现在的版本发，提示词后面写画框比例，参考图变成图片地址，用选中的模型', async () => {
  let release
  const held = new Promise(resolve => { release = resolve })
  const f = await creationFixture({ commands: [ai], beforeCommit: () => held })
  const channel = stand(f)
  try {
    const generation = createImageGeneration({ session: f.session, channel, pageId: page(f) })
    await settled()
    assert.deepEqual(generation.models.get(), {
      models: [{ id: 'a', name: 'Model A' }, { id: 'b', name: 'Model B' }], activeModelId: 'a', loading: false, error: null,
    })
    assert.ok(!('apiKey' in generation.models.get().models[0]), '界面只拿名字，不拿密钥')
    let told = 0
    const stop = generation.models.subscribe(() => told++)
    await generation.models.select('b')
    assert.equal(generation.models.get().activeModelId, 'b'); assert.equal(told, 1)
    stop()
    const saving = f.session.commitCommands([{ type: 'update', id: 'shape:ai', changes: { x: 140 } }])
    const picture = new File([new Uint8Array([137, 80, 78, 71])], 'a.png', { type: 'image/png' })
    const sending = generation.submitImage({ id: 'shape:ai', prompt: '  A red fox  ', references: [picture] })
    await settled()
    assert.ok(!channel.calls.some(([name]) => name === 'submitImageJob'), '还在保存时不发')
    release(); await saving
    assert.deepEqual(await sending, { jobId: 'job' })
    assert.deepEqual(channel.calls.at(-1), ['submitImageJob', {
      expectedRevision: '7', modelId: 'b', pageId: page(f), anchorShapeId: 'shape:ai', displayWidth: 240, displayHeight: 320,
      requests: [{ prompt: 'A red fox\n画面比例参考：240:320。', references: ['data:image/png;base64,iVBORw=='], aspectRatio: '240:320' }],
    }])
    await generation.submitImage({ id: 'shape:ai', prompt: ' ', references: [picture] })
    assert.equal(channel.calls.at(-1)[1].requests[0].prompt, '参考所提供的图片生成新图片。\n画面比例参考：240:320。', '没写字：照参考图生成')
  } finally { release(); f.close() }
})

test('发不出去的说清原因：框已经被删、模型列表读不到', async () => {
  const f = await creationFixture({ commands: [ai] })
  const without = snapshot => Object.fromEntries(Object.entries(snapshot.store).filter(([id]) => id !== 'shape:ai'))
  const gone = stand(f, { reading: snapshot => ({ ...snapshot, store: without(snapshot) }) })
  try {
    const generation = createImageGeneration({ session: f.session, channel: gone, pageId: page(f) })
    await assert.rejects(generation.submitImage({ id: 'shape:ai', prompt: 'x' }), /原目标已删除，未调用生图。/)
    assert.ok(!gone.calls.some(([name]) => name === 'submitImageJob'))
    const closed = new Error('服务没开')
    const broken = createImageGeneration({ session: f.session, channel: { ...gone, imageModels: async () => { throw closed } }, pageId: page(f) })
    await settled()
    assert.deepEqual(broken.models.get(), { models: [], activeModelId: null, loading: false, error: closed }, '原样留着，界面显示时按语言说（#540）')
  } finally { f.close() }
})

test('面板画出来：模型、参考图、提示词、状态和「生成」；没写字也没参考图时不能发；Enter 发、Shift+Enter 换行', async () => {
  const f = await creationFixture({ commands: [ai] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(f), pageId: page(f) })
    await settled()
    const draw = () => renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    assert.equal(draw(), '<div class="ui-root" data-canvas-theme="light"></div>')
    choose(f, ['shape:ai'])
    const panel = draw()
    assert.match(panel, /<form class="ui-gen" aria-label="AI 图片生成" data-status="idle" style="[^"]+">/)
    assert.match(panel, /style="--ui-gen-x:[\d.]+px;--ui-gen-y:[\d.]+px;--ui-gen-w:624px;--ui-gen-most:[\d.]+px"/)
    const labels = [...panel.matchAll(/aria-label="([^"]+)"/g)].map(([, label]) => label)
    assert.deepEqual(labels, ['AI 图片生成', '生图模型', '选择参考图', '自定义 prompt', '发送生成请求'])
    assert.match(panel, /<button type="button" class="ui-gen-select-trigger" aria-label="生图模型" aria-haspopup="listbox" aria-expanded="false">/)
    assert.match(panel, /aria-expanded="false"><span>Model A<\/span>/)
    assert.match(panel, /<input type="file" accept="image\/\*" multiple="" class="ui-gen-file"\/>/)
    assert.match(panel, /<textarea class="ui-gen-prompt" aria-label="自定义 prompt" placeholder="描述你想生成的图片" rows="3"><\/textarea>/)
    assert.match(panel, /<div class="ui-gen-status" aria-live="polite"><\/div>/)
    assert.match(panel, /<button type="submit" class="ui-gen-send" aria-label="发送生成请求" disabled=""><span>生成<\/span>/)
    const key = (more = {}) => ({ key: 'Enter', shiftKey: false, altKey: false, isComposing: false, keyCode: 13, repeat: false, ...more })
    assert.equal(sends(key()), true)
    for (const more of [{ shiftKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }, { repeat: true }, { key: 'a' }]) {
      assert.equal(sends(key(more)), false)
    }
  } finally { f.close() }
})

// #712: the prompt cannot be used while it is being sent, and the page takes the keys from it.
test('没发出去：焦点回到提示词框，接着打的字不会变成画板的工具快捷键；已经点到别处就不抢 (#712)', () => {
  const focused = [], page = { body: {} }, prompt = { focus: options => focused.push(options) }
  const form = { ownerDocument: page, querySelector: name => name === 'textarea' ? prompt : null }
  for (const active of [page.body, null]) { page.activeElement = active; keysToPrompt(form) }
  assert.deepEqual(focused, [{ preventScroll: true }, { preventScroll: true }])
  for (const active of [{}, prompt]) { page.activeElement = active; keysToPrompt(form) }
  keysToPrompt(null)
  assert.equal(focused.length, 2)
})

// #446: the settings read the models their own way; a change there has the panel's list read again.
test('设置里改了模型（加、改、删、换当前）：面板的模型列表重新读；刚读到、读的过程中和没变时不读', () => {
  let reads = 0
  const follow = followSettingsModels(() => { reads++ })
  const one = [{ id: 'a', name: 'A' }], two = [...one, { id: 'b', name: 'B' }]
  follow({ models: [], activeModelId: null, loading: true })
  follow({ models: one, activeModelId: 'a', loading: false })
  assert.equal(reads, 0, '刚读到')
  follow({ models: [{ id: 'a', name: 'A' }], activeModelId: 'a', loading: false })
  follow({ models: one, activeModelId: 'a', loading: true })
  assert.equal(reads, 0, '同样的内容、读的过程中')
  follow({ models: two, activeModelId: 'a', loading: false })
  follow({ models: two, activeModelId: 'b', loading: false })
  follow({ models: one, activeModelId: 'a', loading: false })
  assert.equal(reads, 3, '加了一个、换了当前、删了一个')
})

test('界面语言是英文时，AI 图片框的面板是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: [ai] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(f), pageId: page(f) })
    await settled()
    choose(f, ['shape:ai'])
    const panel = drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    noChinese(panel)
    assert.match(panel, /aria-label="AI Image Generation"/)
    assert.match(panel, /placeholder="Describe the image you want"/)
    assert.match(panel, /aria-label="Send Generation Request"[^>]*><span>Generate<\/span>/)
  } finally { f.close() }
})

test('模型列表读不到时，说明由宿主按界面语言写出：英文下是英文，中文一字不差；没给宿主的写法照它自己的话（#540）', async () => {
  const f = await creationFixture({ commands: [ai] })
  try {
    const silent = appError('serviceSilent', [], { code: 'unreachable' })
    const channel = { ...stand(f), imageModels: async () => { throw silent } }
    const generation = createImageGeneration({ session: f.session, channel, pageId: page(f) })
    await settled()
    choose(f, ['shape:ai'])
    const node = h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} }))
    const alert = markup => markup.match(/<p role="alert" class="ui-gen-picker-alert">([^<]*)<\/p>/)?.[1]
    const english = drawInEnglish(f.interaction, node, { describe })
    noChinese(english)
    assert.equal(alert(english), 'The local service didn’t answer; your changes are kept in this window.')
    assert.equal(alert(drawInEnglish(f.interaction, node)), silent.message, '界面层自己不认宿主的表')
    f.interaction.setPreferences({ language: 'zh-cn' })
    assert.equal(alert(renderToStaticMarkup(h(UiLanguage, { interaction: f.interaction, describe }, node))), '本机服务没有回应，改动先留在窗口里。')
  } finally { f.close() }
})
