import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasInteraction, createEditorSession } from '../engine/index.js'
import { readBoard } from './renderer-preview/board-state.js'
import { createTextEditingFixture } from './renderer-preview/text-editing-fixture.js'
import { memoryTransport } from './renderer-preview/transport.js'

const rows = {
  shapeLinksFixture: ['linkRecords', 'links'], embedsFixture: ['embedRecords'], imageImportFixture: ['imageRecords'], connectionEditingFixture: ['connectionRecords'],
  noteEditingFixture: ['noteRecords'], textEditingFixture: ['textShapes', 'textLayouts', 'textBindings'], videoFixture: ['videoRecords'], drawInput: ['strokes'],
  selectionActions: ['actionShapes', 'actions'], frameInteractionFixture: ['frameRecords'], slidesFixture: ['slidesRecords', 'boardId'],
  eraserFixture: ['erasingIds', 'eraser', 'eraserRecords'], laserFixture: ['laserRecords', 'laserDocument'], focusFixture: ['focusRecords'],
}

test('预览状态：每一列只给出它要的那几类记录，都是副本', () => {
  const records = ['shape:b', 'shape:a', 'asset:a', 'binding:a', 'user:a'].map(id => ({ id, typeName: id.split(':')[0], type: id === 'shape:a' ? 'draw' : 'geo', props: { w: 1 } }))
  const links = [{ id: 'shape:a' }], erasing = { points: [{ x: 1 }] }
  const session = { store: { allRecords: () => [...records], get: id => records.find(record => record.id === id) } }
  const interaction = { state: { get: () => ({ selectedIds: ['shape:gone', 'shape:b'], erasingIds: ['shape:a'], eraser: erasing }) }, getLinks: () => links, getActions: () => ['action'] }
  const read = readBoard({ videoGallery: true, conversationId: 'board', ...Object.fromEntries(Object.keys(rows).filter(flag => flag !== 'textEditingFixture').map(flag => [flag, true])) }, session, interaction)
  const ids = column => read[column].map(record => record.id).join(' ')
  for (const column of ['actionShapes', 'frameRecords', 'eraserRecords', 'laserRecords', 'focusRecords']) assert.equal(ids(column), 'shape:b shape:a', column)
  for (const column of ['linkRecords', 'embedRecords', 'imageRecords', 'videoRecords']) assert.equal(ids(column), 'shape:b shape:a asset:a', column)
  assert.equal(ids('connectionRecords'), 'shape:b shape:a binding:a'); assert.equal(ids('noteRecords'), 'shape:b shape:a user:a'); assert.equal(ids('strokes'), 'shape:a')
  assert.equal(ids('slidesRecords'), 'shape:b shape:a asset:a binding:a user:a'); assert.equal(ids('laserDocument'), 'asset:a binding:a shape:a shape:b user:a')
  assert.deepEqual([read.links, read.actions, read.boardId, read.erasingIds, read.eraser, ids('selectedShapes')], [links, ['action'], 'board', ['shape:a'], erasing, 'shape:b'])
  for (const column of Object.keys(read).filter(name => /[Rr]ecords|Shapes$|strokes|Document/.test(name))) for (const record of read[column]) {
    assert.ok(!records.includes(record), column); record.props.w = 2
  }
  read.links[0].id = 'changed'; read.eraser.points[0].x = 2
  assert.deepEqual([records.map(record => record.props.w), links, erasing], [[1, 1, 1, 1, 1], [{ id: 'shape:a' }], { points: [{ x: 1 }] }])
  const image = { id: 'shape:image', typeName: 'shape', type: 'image', meta: { source: {} }, props: { w: 1, h: 2, crop: { topLeft: { x: 0 } }, flipX: true, flipY: false, assetId: 'asset:a' } }, original = structuredClone(image)
  const [selected] = readBoard({}, { store: { get: () => image } }, { state: { get: () => ({ selectedIds: ['shape:image'] }) } }).selectedShapes
  assert.deepEqual([selected.w, selected.h, selected.crop, selected.flipX, selected.flipY, selected.assetId, selected.props, selected.meta], [1, 2, image.props.crop, true, false, 'asset:a', image.props, image.meta])
  selected.crop.topLeft.x = 1; selected.props.w = 2; selected.meta.source.changed = true; assert.deepEqual(image, original)
  assert.ok(!('videoRecords' in readBoard({ videoFixture: true }, session, interaction)), '只在画板里放了几段视频的不读')
})

test('预览状态：夹具先到、会话和工具后到，中间来问的一律不读画板；都到了才给出各自的列', async () => {
  const { snapshot } = createTextEditingFixture()
  const session = await createEditorSession({ transport: memoryTransport(snapshot), actor: 'preview' })
  const interaction = createCanvasInteraction({ session, camera: { x: 0, y: 0, z: 1 } })
  try {
    const every = { videoGallery: true, conversationId: 'board', ...Object.fromEntries(Object.keys(rows).map(flag => [flag, true])) }
    for (const early of [[undefined, session, interaction], [every, undefined, undefined], [every, session, undefined], [every, undefined, interaction]]) assert.deepEqual(readBoard(...early), {})

    interaction.select('all')
    assert.deepEqual(Object.keys(readBoard({}, session, interaction)), ['selectedShapes'])
    for (const [flag, columns] of Object.entries(rows)) assert.deepEqual(Object.keys(readBoard({ ...every, ...Object.fromEntries(Object.keys(rows).map(name => [name, name === flag])) }, session, interaction)), ['selectedShapes', ...columns], flag)
    const read = readBoard(every, session, interaction)
    assert.ok(read.textShapes.length > 0); assert.equal(read.selectedShapes.length, interaction.state.get().selectedIds.length)
    assert.deepEqual(Object.keys(read.textLayouts), read.textShapes.filter(shape => shape.type !== 'frame').map(shape => shape.id))
    const before = structuredClone(session.store.allRecords())
    read.textShapes[0].x = 1e6; read.selectedShapes[0].props.w = 1e6; read.selectedShapes[0].meta.probe = true
    assert.deepEqual(structuredClone(session.store.allRecords()), before, '读到的是副本')
    assert.ok(!('links' in readBoard(every, session, interaction, '启动失败')), '启动失败后不再问链接')
  } finally { interaction.dispose(); session.dispose() }
})
