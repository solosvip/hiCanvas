import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

// Seen in the old app on a synthetic board, 2026-12-04 (#400): ⌘U opens the window's file
// chooser for pictures and videos; what is chosen goes to the middle of the view. Choosing is
// the host's; the editing layer only says when.
test('⌘U 请宿主选图片或视频；按着不放不重复，别的修饰键不算', async () => {
  let asked = 0
  const f = await creationFixture({ chooseMedia: () => { asked++ } })
  try {
    assert.equal(await f.key('u', { metaKey: true }), true)
    assert.equal(asked, 1)
    await f.key('u', { metaKey: true, repeat: true })
    await f.key('u', { metaKey: true, shiftKey: true })
    await f.key('u', { metaKey: true, altKey: true })
    await f.key('u')
    assert.equal(asked, 1)
  } finally { f.close() }
})

test('写字时 ⌘U 归文字，不选文件；拖动中也不选', async () => {
  let asked = 0
  const f = await creationFixture({
    chooseMedia: () => { asked++ },
    commands: [{ type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 100, y: 100, props: { w: 200, h: 100, fill: 'solid' } }],
  })
  try {
    f.interaction.editText({ type: 'begin', id: 'shape:a' })
    f.interaction.setInputContext({ owner: 'text-editing' })
    await f.key('u', { metaKey: true })
    await f.interaction.editText({ type: 'finish' })
    f.interaction.setInputContext({ owner: 'canvas' })
    f.pointer('down', 150, 150)
    f.pointer('move', 190, 170)
    await f.key('u', { metaKey: true })
    assert.equal(asked, 0)
    await f.pointer('up', 190, 170)
  } finally { f.close() }
})

test('没有宿主接的时候 ⌘U 不算画板的', async () => {
  const f = await creationFixture()
  try { assert.notEqual(await f.key('u', { metaKey: true }), true) } finally { f.close() }
})

// Like any picture brought in, ⌘U waits for what else is under way to end (media-import.js).
test('按住空格平移时 ⌘U 不选文件，松开以后才选', async () => {
  let asked = 0
  const f = await creationFixture({ chooseMedia: () => { asked++ } })
  try {
    await f.key(' ', { code: 'Space' })
    assert.equal(f.interaction.state.get().temporaryTool, 'hand')
    await f.key('u', { metaKey: true })
    assert.equal(asked, 0)
    await f.key(' ', { code: 'Space' }, 'key_up')
    await f.key('u', { metaKey: true })
    assert.equal(asked, 1)
  } finally { f.close() }
})
