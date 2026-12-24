import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StudioUi } from '../ui/studio/index.js'
import { cutOut } from '../ui/studio/making-cut.js'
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
      { id: 'shape:image', kind: 'image', name: 'AI image', status: 'running', bounds: { x: 100, y: 80, w: 240, h: 320 }, rotation: 0, over: [] },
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

test('影片框带风格和秒数，网页框两样都没有；里面有做好的网页就是重新生成；正在做时写不了、按不了', async () => {
  const child = { type: 'create_shape', id: 'shape:in', shapeType: 'embed', parentId: 'shape:page', x: 0, y: 0, props: { w: 240, h: 320, url: '' } }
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

test('压在正在做的框上面的东西，扫光让开；框里别人放的也让开；垫在下面的、上次做的网页不算', async () => {
  const box = (name, x, more = {}) => ({
    type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y: 100, props: { w: 50, h: 40 }, ...more,
  })
  const f = await creationFixture({ commands: [
    box('below', 110), frame('image', 100, says('running')), box('above', 200), box('beside', 700),
    { type: 'create_shape', id: 'shape:old', shapeType: 'embed', parentId: 'shape:image', x: 0, y: 0, props: { w: 240, h: 320, url: '' } },
  ] })
  try {
    const [one] = f.interaction.getBeingMade()
    assert.equal(one.over.length, 1)
    const [{ x, y, w, h: tall }] = one.over
    assert.ok(x <= 200 && x > 190 && x + w >= 250 && y <= 100 && y + tall >= 140, JSON.stringify(one.over))
    await f.session.commitCommands([{ type: 'update', id: 'shape:above', changes: { isLocked: true } }])
    assert.equal(f.interaction.getBeingMade()[0].over.length, 1, '锁住的也让开')
    await f.session.commitCommands([{ type: 'delete', ids: ['shape:above'] }])
    assert.deepEqual(f.interaction.getBeingMade()[0].over, [])
    await f.session.commitCommands([box('in', 10, { parentId: 'shape:image' })])
    assert.equal(f.interaction.getBeingMade()[0].over.length, 1)
  } finally { f.close() }
})

test('扫光让开的地方：碰在一起的并成一块，出了框的收进来；单独选中时四角让出控制点', () => {
  const one = { bounds: { x: 100, y: 100, w: 200, h: 100 }, rotation: 0, over: [] }, at = (x, y, w, h) => ({ x, y, w, h })
  assert.equal(cutOut(one, 1, false), undefined)
  assert.equal(cutOut({ ...one, over: [at(150, 120, 20, 20)] }, 2, false), 'path(evenodd, "M0 0H400V200H0ZM100 40H140V80H100Z")')
  assert.equal(cutOut({ ...one, over: [at(150, 120, 20, 20), at(160, 130, 30, 90)] }, 1, false), 'path(evenodd, "M0 0H200V100H0ZM50 20H90V100H50Z")')
  assert.equal(cutOut(one, 1, true).match(/M/g).length, 5)
  assert.equal(cutOut({ ...one, rotation: Math.PI / 2, over: [at(60, 120, 20, 30)] }, 1, false), 'path(evenodd, "M0 0H200V100H0ZM20 20H50V40H20Z")')
})
