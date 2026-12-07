import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { GenerationPanel } from '../ui/generation-panel.js'
import { createImageGeneration } from '../src/new-editor/image-generation.js'
import { buildAiDraftGenerationPrompt } from '../src/agent-prompts.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #447 part 2: the panel under a chosen AI web page frame. How it looks, where it stands and what it sends
// are held to the old one's readings by the native check draft-panel; here, what decides each of them.
const draft = { cowartAiDraftHolder: true, cowartAiDraftHolderVersion: 1 }
const frame = (id, x, meta) => ({ type: 'create_shape', id, shapeType: 'frame', x, y: 80, props: { w: 1024, h: 576, name: 'AI 网页' }, meta })
const page = frame('shape:page', 100, draft), film = frame('shape:film', 1300, { ...draft, cowartAiFilmHolder: true })
const settled = () => new Promise(resolve => setTimeout(resolve, 0))

// The local service's stand-in: notes what is asked; `kept` answers keeping a picture (null: it cannot).
function stand({ kept = () => ({ assetPath: 'canvas/pages/p/assets/ref.png', fileName: 'ref.png' }) } = {}) {
  const calls = []
  return {
    calls,
    imageModels: async () => ({ models: [], activeModelId: null }),
    saveReference: async body => { calls.push(['saveReference', body]); const answer = kept(body); if (!answer) throw new Error('存不下'); return answer },
    askAgent: async body => { calls.push(['askAgent', body]); return { id: 'request' } },
  }
}
const pageOf = f => Object.values(f.current().store).find(record => record.typeName === 'page').id
const picture = name => new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })

test('单独选中 AI 网页框有面板（kind 为 page）；AI 影片框的是 film（film-panel.test.mjs）', async () => {
  const f = await creationFixture({ commands: [page, film] })
  try {
    f.interaction.select('first')
    assert.deepEqual(f.interaction.getGenerationPanel(), {
      id: 'shape:page', kind: 'page', w: 1024, h: 576, bounds: { x: 100, y: 80, w: 1024, h: 576 }, rotation: 0, generation: null, generating: false,
    })
    f.interaction.select('next')
    assert.equal(f.interaction.getGenerationPanel().kind, 'film')
  } finally { f.close() }
})

test('网页框的面板：没有模型；参考图、提示词、「发送」，名字和提示同旧版；画板说在等连接时写「等待连接」，在做时「处理中」', async () => {
  const f = await creationFixture({ commands: [page] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(), pageId: pageOf(f) })
    await settled()
    const draw = () => renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    f.interaction.select('first')
    const panel = draw()
    assert.match(panel, /<form class="ui-gen ui-gen-page" aria-label="AI 网页生成" data-status="idle"/)
    assert.deepEqual([...panel.matchAll(/aria-label="([^"]+)"/g)].map(([, label]) => label), ['AI 网页生成', '选择参考图', '自定义提示词', '发送草稿请求'])
    assert.match(panel, /<textarea class="ui-gen-prompt" aria-label="自定义提示词" placeholder="描述你想生成的网页" rows="3"><\/textarea>/)
    assert.match(panel, /<button type="submit" class="ui-gen-send" aria-label="发送草稿请求" disabled=""><span>发送<\/span>/)
    const status = async value => {
      await f.session.commitCommands([{ type: 'update', id: 'shape:page', changes: { meta: { ...draft, hicanvasGeneration: { status: value } } } }])
      return draw().match(/<button type="submit"[^>]*>.*?<\/button>/)[0]
    }
    assert.match(await status('waiting'), /disabled=""><span>等待连接<\/span>/)
    assert.match(await status('running'), /disabled=""><span>处理中<\/span>/)
  } finally { f.close() }
})

test('发送：等画板存好，参考图先存进画板资料（存不下的照样随消息发），再把旧版那段话和图片交给 Agent，点名这个框', async () => {
  const f = await creationFixture({ commands: [page] })
  const channel = stand({ kept: body => body.fileName === 'b.png' ? null : { assetPath: 'canvas/pages/p/assets/a.png', fileName: 'a.png' } })
  try {
    const generation = createImageGeneration({ session: f.session, channel, pageId: pageOf(f), requestId: () => 'request-1' })
    await generation.submitDraft({ id: 'shape:page', prompt: ' 做一个首页 ', references: [picture('a.png'), picture('b.png')] })
    const saves = channel.calls.filter(([name]) => name === 'saveReference').map(([, body]) => body)
    assert.deepEqual(saves.map(({ holderShapeId, fileName, mimeType }) => [holderShapeId, fileName, mimeType]), [
      ['shape:page', 'a.png', 'image/png'], ['shape:page', 'b.png', 'image/png'],
    ])
    assert.equal(saves[0].dataUrl, 'data:image/png;base64,iVBORw==')
    const [, asked] = channel.calls.find(([name]) => name === 'askAgent')
    const shape = f.session.store.get('shape:page')
    const expected = buildAiDraftGenerationPrompt({ holderShape: shape, userPrompt: ' 做一个首页 ', referenceAttached: true, references: [
      { file: { name: 'a.png' }, savedReference: { assetPath: 'canvas/pages/p/assets/a.png', fileName: 'a.png' } },
      { file: { name: 'b.png' }, savedReference: null },
    ] })
    assert.equal(asked.prompt, expected)
    for (const line of [
      '[@Cowart](plugin://cowart@cowart-github) 生成 AI HTML', 'Cowart AI draft holder shape: shape:page', 'Target canvas draft slot: 1024 x 576 canvas units.',
      'Target aspect ratio: 16:9 (1.778 width/height).', 'Reference images: 2', 'Reference image local paths:', '1. canvas/pages/p/assets/a.png',
      '2. b.png (local path unavailable)', '- Call insert_cowart_html_draft with draftShapeId: "shape:page".',
    ]) assert.ok(asked.prompt.split('\n').includes(line), line)
    assert.ok(asked.prompt.endsWith('\nPrompt:\n做一个首页'))
    assert.deepEqual(asked.content[0], { type: 'text', text: expected })
    assert.deepEqual(asked.content.slice(1).map(({ type, mimeType, data, _meta }) => [type, mimeType, data, _meta]), [
      ['image', 'image/png', 'iVBORw==', { cowartAiDraftReference: true, cowartAiDraftReferenceIndex: 1, cowartAiDraftHolderShapeId: 'shape:page',
        cowartReferenceFileName: 'a.png', cowartReferenceAssetPath: 'canvas/pages/p/assets/a.png' }],
      ['image', 'image/png', 'iVBORw==', { cowartAiDraftReference: true, cowartAiDraftReferenceIndex: 2, cowartAiDraftHolderShapeId: 'shape:page',
        cowartReferenceFileName: 'b.png', cowartReferenceAssetPath: null }],
    ])
    assert.equal(asked.clientRequestId, 'request-1')
    assert.deepEqual(asked.context, { targetShapeId: 'shape:page', promptType: 'ai_html', aiType: 'html', hasReference: true })
  } finally { f.close() }
})

test('没有参考图时说「Reference images: none」、不带图片；框已经被删就不发', async () => {
  const f = await creationFixture({ commands: [page] })
  const channel = stand()
  try {
    const generation = createImageGeneration({ session: f.session, channel, pageId: pageOf(f) })
    await generation.submitDraft({ id: 'shape:page', prompt: '首页' })
    const [, asked] = channel.calls.find(([name]) => name === 'askAgent')
    assert.ok(asked.prompt.split('\n').includes('Reference images: none'))
    assert.equal(asked.content.length, 1)
    assert.equal(asked.context.hasReference, false)
    await f.session.commitCommands([{ type: 'delete', ids: ['shape:page'] }])
    await assert.rejects(generation.submitDraft({ id: 'shape:page', prompt: '首页' }), /原目标已删除，未发送请求。/)
    assert.equal(channel.calls.filter(([name]) => name === 'askAgent').length, 1)
  } finally { f.close() }
})

test('界面语言是英文时，AI 网页框的面板是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: [page] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(), pageId: pageOf(f) })
    await settled()
    f.interaction.select('first')
    const panel = drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    noChinese(panel)
    assert.match(panel, /aria-label="AI Web Page Generation"/)
    assert.match(panel, /placeholder="Describe the web page you want"/)
    assert.match(panel, /aria-label="Send Draft Request"[^>]*><span>Send<\/span>/)
  } finally { f.close() }
})
