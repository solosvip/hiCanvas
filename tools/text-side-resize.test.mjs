import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { getShapeTextLayout } from '../renderer/geometry.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #552 (E07, 拖文本横边): a text that follows its words keeps a width of its own that is not the one
// it shows (200 when made by a command, 1 when made by a click on the board, its old one after
// 自动大小). Dragging its left or right side starts from the width it shows, as the old app's (read
// offscreen 2026-12-07: 53 shown, 10 dragged, 63 kept), and leaves it of fixed width; before, it
// jumped wide or squeezed to a letter a line.
for (const stored of [200, 1]) {
  test(`随内容变宽的文字（存着的宽度 ${stored}）：拖右边从看到的宽度起算，变成固定宽度`, async () => {
    const text = { type: 'create_shape', id: 'shape:t', shapeType: 'text', x: 100, y: 100, text: 'Ab', props: { w: stored, autoSize: true } }
    const f = await creationFixture({ commands: [text] })
    try {
      const shown = getShapeTextLayout(f.session.store.get('shape:t'))
      f.interaction.select({ ids: ['shape:t'] })
      const right = [100 + shown.w, 100 + shown.h / 2]
      f.pointer('down', ...right)
      f.pointer('move', right[0] + 5, right[1])
      await f.pointer('up', right[0] + 10, right[1])
      const after = f.current().store['shape:t'].props
      assert.equal(after.autoSize, false)
      assert.ok(Math.abs(after.w - (shown.w + 10)) < 0.5, `拖 10 以后宽 ${after.w}，应约为 ${shown.w + 10}`)
    } finally { f.close() }
  })
}

test('固定宽度的文字：拖右边照旧从存着的宽度起算', async () => {
  const text = { type: 'create_shape', id: 'shape:t', shapeType: 'text', x: 100, y: 100, text: 'Ab', props: { w: 160, autoSize: false } }
  const f = await creationFixture({ commands: [text] })
  try {
    const shown = getShapeTextLayout(f.session.store.get('shape:t'))
    f.interaction.select({ ids: ['shape:t'] })
    const right = [100 + 160, 100 + shown.h / 2]
    f.pointer('down', ...right)
    f.pointer('move', right[0] + 5, right[1])
    await f.pointer('up', right[0] + 10, right[1])
    assert.ok(Math.abs(f.current().store['shape:t'].props.w - 170) < 0.5)
  } finally { f.close() }
})
