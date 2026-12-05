import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

// #439: the undo and redo buttons at the top left do what ⌘Z and ⇧⌘Z do, and grey when the
// host says there is nothing left for them (the old ones grey alike).
const shape = { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 100, y: 100, props: { w: 160, h: 110 } }

test('撤销重做按钮做的和 ⌘Z、⇧⌘Z 一样；有没有可撤销、可重做跟着宿主的答复走', async () => {
  const f = await creationFixture({ commands: [shape] })
  try {
    const left = () => [f.interaction.canUndo(), f.interaction.canRedo()]
    const x = () => f.session.store.get('shape:a').x
    assert.deepEqual(left(), [false, false], '刚打开时都没有')
    f.interaction.select('first')
    await f.interaction.runAction('nudge-right')
    assert.equal(x(), 101)
    assert.deepEqual(left(), [true, false], '改过以后能撤销')
    await f.interaction.undo()
    assert.equal(x(), 100)
    assert.deepEqual(left(), [false, true], '撤到头后只能重做')
    await f.interaction.redo()
    assert.equal(x(), 101)
    assert.deepEqual(left(), [true, false])
    await f.interaction.undo()
    assert.equal(await f.interaction.undo(), null, '没有可撤销的时候什么也不发生')
    assert.deepEqual(left(), [false, true])
  } finally { f.close() }
})
