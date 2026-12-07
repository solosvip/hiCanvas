import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { GenerationPanel } from '../ui/generation-panel.js'
import { createImageGeneration } from '../src/new-editor/image-generation.js'
import { buildAiFilmGenerationPrompt } from '../src/agent-prompts.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #447 part 2: the panel under a chosen AI film frame. How it looks, where it stands and what it sends
// are held to the old one's readings by the native check film-panel; here, what decides each of them.
const holder = { cowartAiDraftHolder: true, cowartAiDraftHolderVersion: 1, cowartAiFilmHolder: true }
const frame = (id, x, meta) => ({ type: 'create_shape', id, shapeType: 'frame', x, y: 80, props: { w: 1024, h: 576, name: 'AI 影片' }, meta })
const film = frame('shape:film', 100, { ...holder, cowartFilmStyle: 'data-flow', cowartFilmDuration: 30, cowartFilmMuted: true })
const odd = frame('shape:odd', 1300, { ...holder, cowartFilmStyle: 'western', cowartFilmDuration: 400 })
const plain = frame('shape:plain', 2500, holder)
const pageOf = f => Object.values(f.current().store).find(record => record.typeName === 'page').id
const meta = (f, id) => f.current().store[id].meta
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

test('影片框的面板（kind 为 film）带着它的风格和时长，读法同旧版：不认识的风格算第一种，读不出的时长算 15，超出的收进 1 到 120', async () => {
  const f = await creationFixture({ commands: [film, odd, plain] })
  try {
    choose(f, 0)
    const panel = f.interaction.getGenerationPanel()
    assert.equal(panel.kind, 'film')
    assert.deepEqual(panel.film, { style: 'data-flow', duration: 30 })
    assert.ok(Object.isFrozen(panel.film))
    choose(f, 1)
    assert.deepEqual(f.interaction.getGenerationPanel().film, { style: 'product-launch', duration: 120 })
    choose(f, 2)
    assert.deepEqual(f.interaction.getGenerationPanel().film, { style: 'product-launch', duration: 15 })
  } finally { f.close() }
})

test('改风格、改时长：写进影片框，一次一步撤销；时长四舍五入并收进 1 到 120；读不出、不认识、没变、锁着、不是影片框都不写', async () => {
  const f = await creationFixture({ commands: [film, frame('shape:page', 1300, { cowartAiDraftHolder: true })] })
  try {
    const set = options => f.interaction.setFilmOptions({ id: 'shape:film', ...options })
    assert.equal(await set({ style: 'kinetic-type' }), true)
    assert.equal(meta(f, 'shape:film').cowartFilmStyle, 'kinetic-type')
    assert.equal(await set({ duration: '7.6' }), true)
    assert.equal(meta(f, 'shape:film').cowartFilmDuration, 8)
    assert.equal(await set({ duration: 500 }), true)
    assert.equal(meta(f, 'shape:film').cowartFilmDuration, 120)
    for (const options of [{ style: 'western' }, { duration: 'abc' }, { duration: 0 }, { duration: 120 }, { style: 'kinetic-type' }]) {
      assert.equal(await set(options), false, JSON.stringify(options))
    }
    assert.equal(await f.interaction.setFilmOptions({ id: 'shape:page', style: 'data-flow' }), false)
    assert.equal(meta(f, 'shape:film').cowartFilmMuted, true, '别的设置不动')
    await f.session.undo()
    assert.equal(meta(f, 'shape:film').cowartFilmDuration, 8)
    await f.session.undo()
    await f.session.undo()
    assert.deepEqual([meta(f, 'shape:film').cowartFilmStyle, meta(f, 'shape:film').cowartFilmDuration], ['data-flow', 30])
    await f.session.commitCommands([{ type: 'update', id: 'shape:film', changes: { isLocked: true } }])
    assert.equal(await set({ style: 'kinetic-type' }), false)
  } finally { f.close() }
})

test('影片框的面板画出来：参考图、五个风格（选中的按下、悬停说它适合什么）、提示词、时长和「发送」，名字同旧版', async () => {
  const f = await creationFixture({ commands: [film] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(), pageId: pageOf(f) })
    choose(f, 0)
    const panel = renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    assert.match(panel, /<form class="ui-gen ui-gen-film" aria-label="AI 影片生成" data-status="idle"/)
    assert.deepEqual([...panel.matchAll(/aria-label="([^"]+)"/g)].map(([, label]) => label),
      ['AI 影片生成', '选择参考图', '影片风格', '自定义提示词', '影片时长（秒）', '发送影片生成请求'])
    const styles = [...panel.matchAll(/<button type="button" aria-pressed="(true|false)" title="([^"]+)">.*?<span>([^<]+)<\/span><\/button>/g)]
    assert.deepEqual(styles.map(([, pressed, title, name]) => [name, title, pressed]), [
      ['产品发布', '材质、镜头与产品亮点', 'false'], ['动态文字', '字形变换与节拍排版', 'false'], ['抽象物理', '碰撞、弹性与连续形变', 'false'],
      ['叙事短片', '分镜叙事与纸感拼贴', 'false'], ['数据流', '粒子、路径与信息可视化', 'true'],
    ])
    assert.match(panel, /<textarea class="ui-gen-prompt" aria-label="自定义提示词" placeholder="描述影片内容、镜头和节奏，默认 15 秒" rows="3">/)
    assert.match(panel, /<label>时长<input type="number" min="1" max="120" step="1" aria-label="影片时长（秒）" value="30"\/>秒<\/label>/)
    assert.match(panel, /<div class="ui-gen-footer-start"><div class="ui-gen-film-length">.*<\/div><div class="ui-gen-status"/)
    assert.match(panel, /<g class="ui-gen-film-packet" style="offset-path:path\(&#x27;[^&]+&#x27;\)">/, '数据流的小点沿 Lucide 的线走')
  } finally { f.close() }
})

test('发送影片：旧版那段影片请求和参考图交给 Agent，带上风格、时长和大小；静音的影片框照旧版说不静音（旧版一选中就把它改成不静音）', async () => {
  const f = await creationFixture({ commands: [film] })
  const channel = stand()
  try {
    const generation = createImageGeneration({ session: f.session, channel, pageId: pageOf(f), requestId: () => 'request-1' })
    const picture = new File([new Uint8Array([137, 80, 78, 71])], 'a.png', { type: 'image/png' })
    await generation.submitDraft({ id: 'shape:film', prompt: ' 一支发布片 ', references: [picture] })
    const [, asked] = channel.calls.find(([name]) => name === 'askAgent')
    const shape = f.session.store.get('shape:film')
    const expected = buildAiFilmGenerationPrompt({
      holderShape: { ...shape, meta: { ...shape.meta, cowartFilmMuted: false } }, userPrompt: ' 一支发布片 ', referenceAttached: true,
      references: [{ file: { name: 'a.png' }, savedReference: { assetPath: 'canvas/pages/p/assets/a.png' } }],
    })
    assert.equal(asked.prompt, expected)
    for (const line of [
      '使用 $cowart:cowart-film-gen 生成 AI 影片', 'Selected film style: data-flow (数据流). Read references/data-flow.md.',
      'Cowart AI film holder shape: shape:film', 'Target film slot: 1024 x 576.', 'Duration: 30 seconds. Initial muted: false.',
      'Reference images: 1', '1. canvas/pages/p/assets/a.png',
    ]) assert.ok(asked.prompt.split('\n').includes(line), line)
    assert.ok(asked.prompt.endsWith('\nUser prompt:\n一支发布片'))
    assert.equal(asked.content.length, 2)
    assert.deepEqual(asked.context, {
      targetShapeId: 'shape:film', promptType: 'ai_film', aiType: 'film', hasReference: true,
      filmStyle: 'data-flow', filmDuration: 30, filmMuted: false, filmWidth: 1024, filmHeight: 576,
    })
    assert.equal(meta(f, 'shape:film').cowartFilmMuted, true, '选中、发送都不写画板')
  } finally { f.close() }
})

test('界面语言是英文时，AI 影片框的面板是英文：风格、时长和发送，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: [film] })
  try {
    const generation = createImageGeneration({ session: f.session, channel: stand(), pageId: pageOf(f) })
    choose(f, 0)
    const panel = drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' }, h(GenerationPanel, { interaction: f.interaction, generation, onError() {} })))
    noChinese(panel)
    assert.match(panel, /aria-label="AI Film Generation"/)
    assert.match(panel, /aria-label="Film Style"/)
    assert.match(panel, />Data Flow</)
    assert.match(panel, /aria-label="Film length \(seconds\)"/)
  } finally { f.close() }
})
