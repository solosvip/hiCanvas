import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { memoryTransport } from './renderer-preview/transport.js'
import { createCanvasSnapshot } from '../model/index.js'
import { createEditorSession, createCanvasInteraction } from '../engine/index.js'
import { createFixture } from './perf/fixture.mjs'

test('预览页的内存读写通道数得出提交了几次，失败的也算', async () => {
  const transport = memoryTransport(createCanvasSnapshot())
  assert.equal(transport.getCommitCount(), 0)
  const before = await transport.read()
  await transport.commit({ expectedRevision: before.revision, commands: [{ type: 'create_shape', id: 'shape:test', shapeType: 'geo' }], actor: 'test' })
  assert.equal(transport.getCommitCount(), 1)
  await assert.rejects(transport.commit({ expectedRevision: before.revision, commands: [], actor: 'test' }), /版本/)
  assert.equal(transport.getCommitCount(), 2, '失败的提前提交尝试也必须被计数')
})

test('拖动途中只改工作副本，不读整份快照，松手整次提交并能撤销', async () => {
  const f = createFixture(10), transport = memoryTransport(f.snapshot)
  const session = await createEditorSession({ transport, actor: 'drag-regression' })
  const interaction = createCanvasInteraction({ session, camera: f.viewState.camera, viewport: { w: 1280, h: 800 } })
  let snapshots = 0
  const snapshot = session.store.getStoreSnapshot.bind(session.store)
  session.store.getStoreSnapshot = (...args) => { snapshots++; return snapshot(...args) }
  const target = () => session.store.get(f.targetId), saved = async () => (await transport.read()).snapshot.store[f.targetId].x
  const event = (type, x, y, time) => interaction.dispatch({
    type, point: { x, y }, time, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointer_up' ? 0 : 1,
  })
  try {
    const { x } = target(), { revision } = session.state.get()
    await event('pointer_down', 640, 400, 100)
    await event('pointer_move', 670, 430, 120)
    await event('pointer_move', 740, 470, 140)
    assert.deepEqual([interaction.state.get().mode, transport.getCommitCount(), session.state.get().revision, snapshots], ['dragging', 0, revision, 0])
    assert.ok(target().x > x)
    assert.equal(await saved(), x)
    await event('pointer_up', 740, 470, 160)
    assert.deepEqual([interaction.state.get().mode, transport.getCommitCount()], ['idle', 1])
    assert.notEqual(session.state.get().revision, revision)
    assert.equal(await saved(), target().x)
    await session.undo()
    assert.equal(target().x, x)
  } finally { interaction.dispose(); session.dispose() }
})
