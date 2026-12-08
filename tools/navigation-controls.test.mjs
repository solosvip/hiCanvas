import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { canvasShortcutFor } from '../engine/index.js'

// #442: what the navigation at the bottom left asks of the editor. Read off the old one on
// 2026-12-05: its zoom menu names ⌘ = and ⌘ - for zooming, ⇧ 0, ⇧ 1 and ⇧ 2 for the rest, and
// greys 100% while the view is at it and fitting the selection while nothing is selected.

const shape = (id, x, y) => ({ type: 'create_shape', id, shapeType: 'geo', x, y, props: { w: 160, h: 110 } })

test('缩放菜单名字旁写的键和真按的键同出一张表：放大缩小带 ⌘，其余带 ⇧', async () => {
  const key = (k, extra = {}) => ({ keys: [k], mod: false, alt: false, shift: false, ...extra })
  assert.deepEqual(canvasShortcutFor({ navigate: 'zoom-in' }), key('=', { mod: true }))
  assert.deepEqual(canvasShortcutFor({ navigate: 'zoom-out' }), key('-', { mod: true }))
  assert.deepEqual(canvasShortcutFor({ navigate: 'reset-zoom' }), key('0', { shift: true }))
  assert.deepEqual(canvasShortcutFor({ navigate: 'fit-all' }), key('1', { shift: true }))
  assert.deepEqual(canvasShortcutFor({ navigate: 'fit-selection' }), key('2', { shift: true }))
  assert.equal(canvasShortcutFor({ navigate: 'return-content' }), null, '返回内容没有键')
  const f = await creationFixture({ commands: [shape('shape:a', 100, 100)] })
  try {
    const zoom = () => f.interaction.state.get().camera.z
    f.key('='); f.frame(1000); assert.equal(zoom(), 2, '= 放大一档')
    f.key('+'); f.frame(1000); assert.equal(zoom(), 4, '+ 也放大')
    f.key('-', { metaKey: true }); f.frame(1000); assert.equal(zoom(), 2, '⌘ - 缩小一档')
    f.key('0', { shiftKey: true }); f.frame(1000); assert.equal(zoom(), 1, '⇧ 0 回到 100%')
  } finally { f.close() }
})

// Found against the old app on 2026-12-05 (#442 review): with Shift a keyboard sends _ for the
// minus key, and the old one zooms out at the pointer on it; the new one did nothing.
test('真键盘的 ⇧ - 送来的是 _：照样缩小一档，以指针为中心；⇧ + 放大，同样以指针为中心', async () => {
  const f = await creationFixture({ commands: [shape('shape:a', 100, 100)] })
  try {
    const camera = () => f.interaction.state.get().camera
    const screen = p => ({ x: (p.x + camera().x) * camera().z, y: (p.y + camera().y) * camera().z })
    f.pointer('move', 300, 200)
    const under = { x: 300 / camera().z - camera().x, y: 200 / camera().z - camera().y }
    f.key('_', { code: 'Minus', shiftKey: true }); f.frame(1000)
    assert.equal(camera().z, 0.5, '⇧ - 缩小一档')
    assert.deepEqual(screen(under), { x: 300, y: 200 }, '指针下的那一点没动')
    f.key('+', { code: 'Equal', shiftKey: true }); f.frame(1000)
    assert.equal(camera().z, 1, '⇧ + 放大一档')
    assert.deepEqual(screen(under), { x: 300, y: 200 })
  } finally { f.close() }
})

test('视角操作能不能做跟着状态走：在 100% 时不能回 100%，没有内容不能适合全部，没选中不能适合所选', async () => {
  const empty = await creationFixture()
  try {
    const can = action => empty.interaction.canNavigate(action)
    assert.deepEqual(['zoom-in', 'zoom-out', 'reset-zoom', 'fit-all', 'fit-selection', 'return-content'].map(can), [true, true, false, false, false, false])
    empty.interaction.navigate('zoom-in'); empty.frame(1000)
    assert.equal(can('reset-zoom'), true)
    assert.throws(() => can('spin'), { detail: /Unknown view action/ })
  } finally { empty.close() }
  const f = await creationFixture({ commands: [shape('shape:a', 100, 100)] })
  try {
    assert.equal(f.interaction.canNavigate('fit-all'), true)
    assert.equal(f.interaction.canNavigate('fit-selection'), false)
    f.interaction.select('first')
    assert.equal(f.interaction.canNavigate('fit-selection'), true)
    f.interaction.setCamera({ x: -5000, y: -5000, z: 1 })
    assert.equal(f.interaction.canNavigate('return-content'), true, '内容全在视野外时能返回内容')
  } finally { f.close() }
})
