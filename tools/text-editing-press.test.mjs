import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { toRichText } from '@tldraw/tlschema'
import { creationFixture } from './creation-test-fixture.mjs'

// Seen in the old app on a synthetic board, 2026-12-04 (#400, after #290): with a rectangle's
// words being edited, a right press on them or beside them ends the editing, the words saved, and
// opens the context menu on what is under it (selected); a middle press leaves the editing on.
const boxes = [
  { type: 'create_shape', id: 'shape:box', shapeType: 'geo', x: 100, y: 100, props: { w: 200, h: 100 } },
  { type: 'create_shape', id: 'shape:other', shapeType: 'geo', x: 500, y: 100, props: { w: 200, h: 100 } },
]
const words = (f, id) => f.current().store[id].props.richText.content[0]?.content?.[0]?.text
async function press(f, x, y, button) {
  await f.pointer('down', x, y, { button, buttons: button === 1 ? 4 : 2 })
  await f.pointer('up', x, y, { button })
}

test('写字时按中键还在写；按右键结束编辑、存下字，右键按着的形状被选中', async () => {
  const f = await creationFixture({ commands: boxes })
  try {
    f.interaction.editText({ type: 'begin', id: 'shape:box' })
    f.interaction.editText({ type: 'update', content: toRichText('Hi') })
    await press(f, 200, 150, 1)
    assert.equal(f.interaction.state.get().textEditing?.id, 'shape:box', '中键')
    assert.equal(f.commits.length, 0)
    await press(f, 600, 150, 2)
    assert.equal(f.interaction.state.get().textEditing, null)
    assert.equal(words(f, 'shape:box'), 'Hi')
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:other'])
  } finally { f.close() }
})

test('右键按在正在写的形状上：结束编辑，它仍被选中', async () => {
  const f = await creationFixture({ commands: boxes })
  try {
    f.interaction.editText({ type: 'begin', id: 'shape:box' })
    f.interaction.editText({ type: 'update', content: toRichText('Hi') })
    await press(f, 200, 150, 2)
    assert.equal(f.interaction.state.get().textEditing, null)
    assert.equal(words(f, 'shape:box'), 'Hi')
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:box'])
  } finally { f.close() }
})
