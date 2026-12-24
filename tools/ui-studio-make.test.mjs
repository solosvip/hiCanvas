import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StudioUi } from '../ui/studio/index.js'
import { filmSeconds } from '../ui/generation-counts.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #963: AI frames in the studio interface: what the editing layer says of those being filled, and what the
// bar over one holds; what is pressed and sent, and the looks, are studio-make-steps' in a real window.
const metas = {
  image: { cowartAiImageHolder: true }, page: { cowartAiDraftHolder: true },
  film: { cowartAiDraftHolder: true, cowartAiFilmHolder: true, cowartFilmDuration: 24 },
}
const frame = (kind, x, more = {}) => ({
  type: 'create_shape', id: `shape:${kind}`, shapeType: 'frame', x, y: 80, props: { w: 240, h: 320, name: `AI ${kind}` }, meta: { ...metas[kind], ...more },
})
const says = status => ({ hicanvasGeneration: { status } })
const models = known => ({ get: () => known, subscribe: () => () => {}, refresh() {}, select: async () => {} })
const one = models({ models: [{ id: 'a', name: '模型甲' }], activeModelId: 'a', loading: false, error: null })
const draw = (f, generation) => renderToStaticMarkup(h(StudioUi, {
  interaction: f.interaction, navigate: () => {}, attachMinimap: () => () => {}, generation, onError: error => { throw error },
}))

test('正在做的 AI 框报出它是什么、叫什么、到哪一步、在哪；普通框、没开始的、做完的、没成的都不报', async () => {
  const f = await creationFixture({ commands: [frame('image', 100, says('running')), frame('page', 500), frame('film', 900, says('failed')),
    { type: 'create_shape', id: 'shape:plain', shapeType: 'frame', x: 1300, y: 80, props: { w: 200, h: 200, name: '画框' }, meta: says('running') }] })
  try {
    assert.deepEqual(f.interaction.getBeingMade(), [
      { id: 'shape:image', kind: 'image', name: 'AI image', status: 'running', bounds: { x: 100, y: 80, w: 240, h: 320 }, rotation: 0 },
    ])
    const update = (id, changes) => f.session.commitCommands([{ type: 'update', id, changes }])
    await update('shape:page', { meta: says('waiting') })
    assert.deepEqual(f.interaction.getBeingMade().map(found => [found.kind, found.status]), [['image', 'running'], ['page', 'waiting']])
    await update('shape:image', { x: 160 })
    assert.equal(f.interaction.getBeingMade()[0].bounds.x, 160, '框挪了，跟着挪')
    await update('shape:image', { meta: says('succeeded') })
    await update('shape:page', { meta: says('interrupted') })
    assert.deepEqual(f.interaction.getBeingMade(), [])
  } finally { f.close() }
})

test('做好了没有：框自己说做好了，或者原地换成了一样大的图；没成的、被删掉的都不算', async () => {
  const f = await creationFixture({ commands: [frame('image', 100, says('running')), frame('page', 500, says('working'))] })
  try {
    const [image, page] = f.interaction.getBeingMade()
    assert.equal(f.interaction.hasCome(image), false)
    await f.session.commitCommands([{ type: 'update', id: page.id, changes: { meta: says('completed') } }])
    assert.equal(f.interaction.hasCome(page), true)
    await f.session.commitCommands([{ type: 'delete', ids: [image.id] }])
    assert.equal(f.interaction.hasCome(image), false, '删掉的框')
    await f.session.commitCommands([{ type: 'create_shape', id: 'shape:picture', shapeType: 'image', x: 100, y: 80, props: { w: 240, h: 320 } }])
    assert.equal(f.interaction.hasCome(image), true, '原地换成了图')
  } finally { f.close() }
})

test('选中空的 AI 图片框：一行字、参考图、模型、比例、生成；没写字按不了；没有生成接口时不出这一条', async () => {
  const f = await creationFixture({ commands: [frame('image', 100)] })
  try {
    f.interaction.select('first')
    const markup = draw(f, { models: one })
    const parts = [...markup.matchAll(/data-testid="(make\.[a-z]+)"/g)].map(match => match[1])
    assert.deepEqual(parts, ['make.prompt', 'make.reference', 'make.model', 'make.size', 'make.send'])
    assert.match(markup, /placeholder="画一张什么样的图"/)
    assert.match(markup, /模型甲/)
    assert.match(markup, /<button[^>]*type="submit"[^>]*disabled=""[^>]*>/)
    assert.match(markup, /aria-label="尺寸：3:4"/)
    assert.doesNotMatch(draw(f), /make\./)
    assert.match(draw(f, { models: models({ models: [], activeModelId: null, loading: false, error: null }) }), /添加模型/)
  } finally { f.close() }
})

test('影片框带风格和秒数，网页框两样都没有；里面有东西了就是重新生成；正在做时写不了、按不了', async () => {
  const child = { type: 'create_shape', id: 'shape:in', shapeType: 'geo', parentId: 'shape:page', x: 10, y: 10, props: { w: 50, h: 50 } }
  const f = await creationFixture({ commands: [frame('film', 100), frame('page', 500), child] })
  try {
    f.interaction.select('first')
    const film = draw(f, { models: one })
    assert.match(film, /data-testid="make.style"[^>]*>产品发布/)
    assert.match(film, /24 秒/)
    assert.doesNotMatch(film, /make\.model/)
    f.interaction.select('next')
    assert.equal(f.interaction.getGenerationPanel().filled, true)
    const page = draw(f, { models: one })
    assert.match(page, /重新生成/)
    assert.match(page, /placeholder="想怎么改，再说一句"/)
    assert.doesNotMatch(page, /make\.(style|length|model)/)
    await f.session.commitCommands([{ type: 'update', id: 'shape:page', changes: { meta: says('working') } }])
    const busy = draw(f, { models: one })
    assert.match(busy, /placeholder="AI 正在做"/)
    assert.match(busy, /<textarea[^>]*disabled=""/)
  } finally { f.close() }
})

test('秒数收在 1 到 120 之间，认不出的不改', () => {
  assert.deepEqual([filmSeconds('24', 15), filmSeconds('0.4', 15), filmSeconds('900', 15), filmSeconds('', 15), filmSeconds('字', 15)], [24, 1, 120, 15, 15])
})
