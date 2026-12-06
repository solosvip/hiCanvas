import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { createImageGallery } from './renderer-preview/image-fixtures.js'
import { memoryTransport } from './renderer-preview/transport.js'

// #447 part 4: what the editing layer tells the show of a slide set (演示幻灯片). How it looks and what
// is pressed in it are held to the old one's readings by the native check slides-show.
const frame = (id, x, props = {}) => ({
  type: 'create_shape', id, shapeType: 'frame', x, y: 600, props: { w: 500, h: 200, ...props }, meta: { cowartAiSlides: true },
})
const page = (id, x, w, h) => ({
  type: 'create_shape', id, shapeType: 'embed', parentId: 'shape:deck', x, y: 20, props: { w, h, url: 'data:text/html,<p>a</p>' },
  meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: `/assets/${id.slice(6)}.html` },
})
async function setup(commands) {
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, commands)
  const session = await createEditorSession({ actor: 'slides-show', transport: memoryTransport(snapshot) })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  return { session, interaction, close: () => { interaction.dispose(); session.dispose() } }
}

test('幻灯片的演示：名字和按顺序的页（图片或网页、大小）；空的没有页；别的东西没有演示', async () => {
  const picture = {
    type: 'put', record: { ...structuredClone(createImageGallery().snapshot.store['shape:image-0']), id: 'shape:picture', parentId: 'shape:deck', x: 400 },
  }
  const f = await setup([
    frame('shape:deck', 100, { name: '季度回顾' }), frame('shape:empty', 900), page('shape:second', 240, 320, 180), page('shape:first', 20, 200, 120),
    { type: 'create_shape', id: 'shape:note', shapeType: 'geo', parentId: 'shape:deck', x: 300, y: 20, props: { w: 60, h: 60 } }, picture,
  ])
  try {
    const show = f.interaction.getSlidesShow('shape:deck')
    const size = f.session.store.get('shape:picture').props
    assert.deepEqual(show, {
      id: 'shape:deck', name: '季度回顾',
      pages: [
        { id: 'shape:first', kind: 'page', w: 200, h: 120 }, { id: 'shape:second', kind: 'page', w: 320, h: 180 },
        { id: 'shape:picture', kind: 'image', w: size.w, h: size.h },
      ],
    }, '页按左右的位置排，图形不算页')
    assert.ok(Object.isFrozen(show) && Object.isFrozen(show.pages) && Object.isFrozen(show.pages[0]))
    assert.deepEqual(f.interaction.getSlidesShow('shape:empty'), { id: 'shape:empty', name: '', pages: [] })
    assert.equal(f.interaction.getSlidesShow('shape:note'), null)
    assert.equal(f.interaction.getSlidesShow('shape:gone'), null)
    assert.equal(f.interaction.getSlidesShow(undefined), null)
  } finally { f.close() }
})

test('演示时页有变化就跟着变：删掉一页少一页，删掉整套就没有演示', async () => {
  const f = await setup([frame('shape:deck', 100), page('shape:first', 20, 200, 120), page('shape:second', 240, 200, 120)])
  try {
    assert.equal(f.interaction.getSlidesShow('shape:deck').pages.length, 2)
    await f.session.commitCommands([{ type: 'delete', ids: ['shape:first'] }])
    assert.deepEqual(f.interaction.getSlidesShow('shape:deck').pages.map(one => one.id), ['shape:second'])
    await f.session.commitCommands([{ type: 'delete', ids: ['shape:deck'] }])
    assert.equal(f.interaction.getSlidesShow('shape:deck'), null)
  } finally { f.close() }
})
