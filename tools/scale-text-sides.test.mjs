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
const text = props => ({ type: 'create_shape', id: 'shape:t', shapeType: 'text', x: 100, y: 100, text: 'Ab', props })

// One of the text's sides, at `side` across from its left, dragged `by` across; its record after.
async function dragSide(f, side, by) {
  const middle = 100 + getShapeTextLayout(f.session.store.get('shape:t')).h / 2
  f.interaction.select({ ids: ['shape:t'] })
  f.pointer('down', 100 + side, middle)
  f.pointer('move', 100 + side + by / 2, middle)
  await f.pointer('up', 100 + side + by, middle)
  return f.current().store['shape:t']
}

for (const stored of [200, 1]) {
  test(`随内容变宽的文字（存着的宽度 ${stored}）：拖右边从看到的宽度起算，变成固定宽度`, async () => {
    const f = await creationFixture({ commands: [text({ w: stored, autoSize: true })] })
    try {
      const shown = getShapeTextLayout(f.session.store.get('shape:t')).w
      const { props: after } = await dragSide(f, shown, 10)
      assert.equal(after.autoSize, false)
      assert.ok(Math.abs(after.w - (shown + 10)) < 0.5, `拖 10 以后宽 ${after.w}，应约为 ${shown + 10}`)
    } finally { f.close() }
  })
}

test('随内容变宽的文字：拖左边往左 10，也从看到的宽度起算，右边不动', async () => {
  const f = await creationFixture({ commands: [text({ w: 200, autoSize: true })] })
  try {
    const shown = getShapeTextLayout(f.session.store.get('shape:t')).w
    const after = await dragSide(f, 0, -10)
    assert.equal(after.props.autoSize, false)
    assert.ok(Math.abs(after.props.w - (shown + 10)) < 0.5, `拖 10 以后宽 ${after.props.w}，应约为 ${shown + 10}`)
    assert.ok(Math.abs(after.x + after.props.w - (100 + shown)) < 0.5, '右边留在原处')
  } finally { f.close() }
})

test('固定宽度的文字：拖右边照旧从存着的宽度起算', async () => {
  const f = await creationFixture({ commands: [text({ w: 160, autoSize: false })] })
  try {
    assert.ok(Math.abs((await dragSide(f, 160, 10)).props.w - 170) < 0.5)
  } finally { f.close() }
})
