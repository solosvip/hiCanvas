import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { createResultInsert } from '../src/new-editor/image-results.js'
import { memoryTransport } from './renderer-preview/transport.js'

// #446: a picture from 图片结果 put on the board as the old one puts it. Where the button is, the dialog
// and what the window shows are the native check host-menu's; here, the record it makes.
async function setup() {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [
    { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 0, y: 0, props: { w: 100, h: 80 } },
  ]).snapshot
  // As the product's service answers: what changed, not each command's own answer.
  const transport = memoryTransport(snapshot), commit = transport.commit
  transport.commit = async request => { const { results, ...reply } = await commit(request); return reply }
  const session = await createEditorSession({ actor: 'image-results', transport })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  interaction.setViewport({ w: 1000, h: 600 })
  // Something chosen first, as a person would have: the picture takes the selection's place.
  interaction.select('first')
  interaction.setCamera({ x: -200, y: 100, z: 2 })
  const measured = []
  const insert = createResultInsert({ session, interaction, pageId: 'page:page', measure: async src => { measured.push(src); return { w: 1024, h: 768 } } })
  return { session, interaction, insert, measured, close() { interaction.dispose(); session.dispose() } }
}

test('放入画板：左上角在视野正中，宽不过 512、按比例高，放在最上面并选中；记录名字和类型照地址', async () => {
  const f = await setup()
  try {
    const id = await f.insert({ src: '/c/board/assets/generated-1.jpg', createdAt: '2026-12-06T00:00:00.000Z' })
    assert.deepEqual(f.measured, ['/c/board/assets/generated-1.jpg'])
    const shape = f.session.store.get(id), asset = f.session.store.get(shape.props.assetId)
    assert.deepEqual([shape.type, shape.parentId, shape.x, shape.y, shape.props.w, shape.props.h], ['image', 'page:page', 450, 50, 512, 384],
      '视野 1000×600、缩放 2、相机 (-200, 100)：正中在 (450, 50)')
    assert.ok(shape.index > f.session.store.get('shape:a').index)
    assert.deepEqual(asset.props, {
      name: 'generated-1.jpg', src: '/c/board/assets/generated-1.jpg', w: 1024, h: 768, mimeType: 'image/jpeg', isAnimated: false,
    })
    assert.deepEqual(f.interaction.state.get().selectedIds, [id])
    const png = f.session.store.get((await f.insert({ src: '/c/board/assets/generated-2.png' }))).props.assetId
    assert.equal(f.session.store.get(png).props.mimeType, 'image/png')
  } finally { f.close() }
})

test('图片载不进来：什么也不放，照实说（字同旧版）', async () => {
  const f = await setup()
  try {
    const failing = createResultInsert({ session: f.session, interaction: f.interaction, pageId: 'page:page', measure: async () => {
      throw new Error('结果已保存，但图片未能载入。可在“菜单栏 → 图片结果”中找回或下载。')
    } })
    await assert.rejects(failing({ src: '/c/board/assets/generated-3.png' }), /图片未能载入/)
    assert.equal(f.session.store.allRecords().filter(record => record.typeName === 'shape').length, 1)
  } finally { f.close() }
})
