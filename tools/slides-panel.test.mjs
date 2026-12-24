import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { GenerationPanel } from '../ui/generation-panel.js'
import { freshPages, pageCount } from '../ui/generation-counts.js'
import { createImageGeneration } from '../src/new-editor/image-generation.js'
import { buildAiSlidesGenerationPrompt } from '../src/agent-prompts.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #447 part 3: the panel under an AI slide set with no pages yet. How it looks, where it stands and what
// it sends are held to the old one's readings by the native check slides-panel; here, what decides them.
const slides = { cowartAiSlides: true, cowartAiSlidesVersion: 1, cowartAiSlidesFlow: 'horizontal', cowartAiSlidesGap: 32, cowartAiSlidesPadding: 12 }
const set = (id, x, meta = slides) => ({ type: 'create_shape', id, shapeType: 'frame', x, y: 80, props: { w: 1048, h: 600, name: 'AI 幻灯片' }, meta })
const empty = set('shape:empty', 100), full = set('shape:full', 1300), plain = set('shape:plain', 2500, {})
const page = { type: 'create_shape', id: 'shape:page-1', shapeType: 'image', parentId: 'shape:full', x: 12, y: 12, props: { w: 1024, h: 576 } }
const note = { type: 'create_shape', id: 'shape:note', shapeType: 'note', parentId: 'shape:empty', x: 40, y: 40 }
const pageOf = f => Object.values(f.current().store).find(record => record.typeName === 'page').id
// The sets one after another, as Tab steps through them: the empty one, the full one, the plain frame.
const choose = (f, step) => { f.interaction.select('first'); for (let i = 0; i < step; i++) f.interaction.select('next') }

function stand() {
  const calls = []
  return {
    calls,
    imageModels: async () => ({ models: [], activeModelId: null }),
    saveReference: async body => { calls.push(['saveReference', body]); return { assetPath: `canvas/pages/p/assets/${body.fileName}` } },
    askAgent: async body => { calls.push(['askAgent', body]); return { id: 'request' } },
  }
}

test('只有还没有页的 AI 幻灯片有面板（kind 为 slides）：放进去的不是页（便签）不算；有了页、普通框都没有', async () => {
  const f = await creationFixture({ commands: [empty, full, page, plain, note] })
  try {
    choose(f, 0)
    const panel = f.interaction.getGenerationPanel()
    assert.equal(panel.kind, 'slides')
    assert.equal(panel.id, 'shape:empty')
    choose(f, 1)
    assert.equal(f.interaction.getGenerationPanel(), null)
    choose(f, 2)
    assert.equal(f.interaction.getGenerationPanel(), null)
    choose(f, 3)
    assert.equal(f.interaction.getGenerationPanel().id, 'shape:empty', '只有这三个框轮着选')
  } finally { f.close() }
})

test('页数：起先 5 页；3、5、10 照选；自定义的四舍五入、收进 1 到 50，读不出算 1', () => {
  assert.deepEqual(freshPages, { mode: '5', custom: '5' })
  assert.ok(Object.isFrozen(freshPages))
  for (const mode of ['3', '5', '10']) assert.equal(pageCount({ mode, custom: '80' }), Number(mode))
  const custom = value => pageCount({ mode: 'custom', custom: value })
  assert.deepEqual(['12', '7.6', '80', '0', '-3', '', 'abc', '50'].map(custom), [12, 8, 50, 1, 1, 1, 1, 50])
})

test('幻灯片的面板画出来：参考图、提示词、页数按钮和「发送」，名字同旧版；页数的列表起先收着', async () => {
  const f = await creationFixture({ commands: [empty] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(), pageId: pageOf(f) })
    choose(f, 0)
    const panel = renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    assert.match(panel, /<form class="ui-gen ui-gen-page" aria-label="AI 幻灯片生成" data-status="idle"/)
    assert.deepEqual([...panel.matchAll(/aria-label="([^"]+)"/g)].map(([, label]) => label),
      ['AI 幻灯片生成', '选择参考图', '自定义幻灯片提示词', '发送幻灯片生成请求'])
    assert.match(panel, /placeholder="描述你想生成的幻灯片，或将图片和网页放进幻灯片…"/)
    assert.match(panel, /<div class="ui-gen-footer"><div class="ui-gen-status"[^>]*><\/div><div class="ui-gen-slides-actions"><div class="ui-gen-pages">/)
    const trigger = '<button type="button" class="ui-gen-pages-trigger" aria-haspopup="listbox" aria-expanded="false">'
    assert.ok(panel.includes(`${trigger}<span class="ui-gen-pages-label">页数</span><span>5 页</span><svg`))
    assert.doesNotMatch(panel, /role="listbox"/)
  } finally { f.close() }
})

test('发送幻灯片：旧版那段幻灯片请求、页数和参考图交给 Agent，参考图照旧版命名和标记；不写画板', async () => {
  const f = await creationFixture({ commands: [empty] })
  const channel = stand()
  try {
    const generation = createImageGeneration({ session: f.session, channel, pageId: pageOf(f), requestId: () => 'request-1' })
    const before = f.current().store['shape:empty']
    const unnamed = new File([new Uint8Array([137, 80, 78, 71])], '', { type: 'image/png' })
    await generation.submitSlides({ id: 'shape:empty', prompt: ' 潮汐 ', references: [unnamed], pageCount: 12 })
    const [, kept] = channel.calls.find(([name]) => name === 'saveReference')
    assert.equal(kept.fileName, 'slides-reference-1.png')
    assert.equal(kept.holderShapeId, 'shape:empty')
    const [, asked] = channel.calls.find(([name]) => name === 'askAgent')
    const expected = buildAiSlidesGenerationPrompt({
      slidesShape: f.session.store.get('shape:empty'), pageCount: 12, userPrompt: ' 潮汐 ', referenceAttached: true,
      references: [{ file: unnamed, savedReference: { assetPath: 'canvas/pages/p/assets/slides-reference-1.png' } }],
    })
    assert.equal(asked.prompt, expected)
    assert.ok(asked.prompt.includes('- Call insert_cowart_html_draft exactly 12 times, once per page, in page order.'))
    assert.equal(asked.clientRequestId, 'request-1')
    assert.deepEqual(asked.context, { promptType: 'ai_slides', targetShapeId: 'shape:empty', aiType: 'slides', hasReference: true, pageCount: 12 })
    assert.equal(asked.content.length, 2)
    assert.deepEqual(asked.content[0], { type: 'text', text: expected })
    assert.deepEqual(asked.content[1]._meta, {
      cowartAiSlidesReference: true, cowartAiSlidesReferenceIndex: 1, cowartAiSlidesShapeId: 'shape:empty',
      cowartReferenceFileName: null, cowartReferenceAssetPath: 'canvas/pages/p/assets/slides-reference-1.png',
    })
    assert.deepEqual(f.current().store['shape:empty'], before, '发送不写画板')
  } finally { f.close() }
})

test('发送幻灯片：幻灯片已删时不发，说原目标已删除', async () => {
  const f = await creationFixture({ commands: [empty] })
  const channel = stand()
  try {
    const generation = createImageGeneration({ session: f.session, channel, pageId: pageOf(f) })
    await f.session.commitCommands([{ type: 'delete', ids: ['shape:empty'] }])
    await assert.rejects(generation.submitSlides({ id: 'shape:empty', prompt: 'x', references: [], pageCount: 5 }), /原目标已删除，未发送请求。/)
    assert.deepEqual(channel.calls, [])
  } finally { f.close() }
})

test('界面语言是英文时，AI 幻灯片的面板是英文：页数和发送，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: [empty] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(), pageId: pageOf(f) })
    choose(f, 0)
    const panel = drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    noChinese(panel)
    assert.match(panel, /aria-label="AI Slides Generation"/)
    assert.match(panel, />Pages<\/span><span>5 pages<\/span>/)
    assert.match(panel, /aria-label="Send Slides Request"/)
  } finally { f.close() }
})
