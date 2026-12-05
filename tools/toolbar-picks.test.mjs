import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { canvasShortcutFor } from '../engine/index.js'

// #438: what the toolbar asks of the editor beyond switching tools. Read off the old toolbar on
// 2026-12-04: a button pressed without a pointer does what a click on it does; 1–9 and 0 press the
// first ten buttons it shows (feature list A37); its media button opens the file chooser.

test('键盘选工具和点一下一样：几何先定形状，AI 框在视口中央建好并选中，其余只换工具', async () => {
  const f = await creationFixture()
  try {
    f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'star' })
    assert.deepEqual([f.interaction.state.get().toolId, f.interaction.state.get().creation.geo], ['geo', 'star'])
    assert.equal(f.commits.length, 0, '几何工具只是选上，不建形状')
    await f.interaction.pressToolbarButton({ toolId: 'ai-draft' })
    const [frame] = f.shapes()
    assert.equal(frame.type, 'frame')
    assert.equal(frame.x + frame.props.w / 2, 640); assert.equal(frame.y + frame.props.h / 2, 400)
    assert.deepEqual(f.interaction.state.get().selectedIds, [frame.id])
    assert.equal(f.interaction.state.get().toolId, 'select', 'AI 框建完回到选择')
    f.interaction.pressToolbarButton({ toolId: 'hand' })
    assert.equal(f.interaction.state.get().toolId, 'hand')
    f.interaction.setCreationOptions({ toolLocked: true })
    f.interaction.pressToolbarButton({ toolId: 'annotation' })
    assert.equal(f.interaction.state.get().creation.toolLocked, false, '选标注解开工具锁定')
  } finally { f.close() }
})

test('选工具的参数不对就拒绝，什么都不改', async () => {
  const f = await creationFixture({ toolIds: ['select', 'hand', 'geo'] })
  try {
    for (const bad of [null, [], { toolId: 'draw' }, { toolId: 'hand', geo: 'star' }, { toolId: 'geo', geo: 'blob' }, { toolId: 'geo', extra: 1 }]) {
      assert.throws(() => f.interaction.pressToolbarButton(bad), JSON.stringify(bad))
    }
    assert.equal(f.interaction.state.get().toolId, 'select')
  } finally { f.close() }
})

test('数字键按工具栏登记的前十个按钮：1–9 是第一到第九个，0 是第十个；没登记的数字不处理', async () => {
  const chosen = []
  const f = await creationFixture({ chooseMedia: () => chosen.push('media') })
  try {
    f.key('3'); assert.equal(f.interaction.state.get().toolId, 'select', '工具栏还没登记时数字键不处理')
    f.interaction.numberToolbarButtons([{ toolId: 'annotation' }, { toolId: 'select' }, { toolId: 'hand' }, { toolId: 'ai-image' },
      { media: true }, { toolId: 'draw' }, { toolId: 'eraser' }, { toolId: 'text' }, { toolId: 'geo', geo: 'cloud' }, { toolId: 'note' }])
    f.key('3'); assert.equal(f.interaction.state.get().toolId, 'hand')
    f.key('9'); assert.deepEqual([f.interaction.state.get().toolId, f.interaction.state.get().creation.geo], ['geo', 'cloud'])
    f.key('0'); assert.equal(f.interaction.state.get().toolId, 'note')
    f.key('5'); assert.deepEqual(chosen, ['media'])
    await f.key('4'); assert.equal(f.shapes().length, 1, 'AI 图片在中央建好')
    f.interaction.numberToolbarButtons([{ toolId: 'select' }])
    f.key('3'); assert.equal(f.interaction.state.get().toolId, 'select', '登记变少后多出的数字不再处理')
    f.key('1', { shiftKey: true }); f.key('1', { metaKey: true }); f.key('1', { repeat: true })
    assert.equal(f.interaction.state.get().toolId, 'select')
    f.interaction.setShortcutsEnabled(false); f.interaction.pressToolbarButton({ toolId: 'hand' }); f.key('1')
    assert.equal(f.interaction.state.get().toolId, 'hand', '快捷键关掉时数字键也不处理')
  } finally { f.close() }
})

test('工具栏登记的按钮不对就拒绝：最多十个，只能是开放的工具或打开媒体', async () => {
  const f = await creationFixture({ toolIds: ['select', 'hand'] })
  try {
    const eleven = Array.from({ length: 11 }, () => ({ toolId: 'select' }))
    for (const bad of [null, {}, eleven, [{ toolId: 'draw' }], [{ media: false }], [{ toolId: 'select', geo: 'star' }]]) {
      assert.throws(() => f.interaction.numberToolbarButtons(bad), JSON.stringify(bad))
    }
  } finally { f.close() }
})

test('媒体按钮：宿主能选文件时打开，返回是否打开了', async () => {
  const chosen = []
  const f = await creationFixture({ chooseMedia: () => chosen.push(1) })
  const none = await creationFixture()
  try {
    assert.equal(f.interaction.pressToolbarButton({ media: true }), true); assert.deepEqual(chosen, [1])
    assert.equal(none.interaction.pressToolbarButton({ media: true }), false, '宿主不支持选文件')
    assert.throws(() => f.interaction.pressToolbarButton({ media: true, toolId: 'select' }))
  } finally { f.close(); none.close() }
})

test('界面能读到本产品开放哪些工具，只摆这些', async () => {
  const f = await creationFixture({ toolIds: ['select', 'hand', 'geo'] })
  try {
    assert.deepEqual(f.interaction.tools, ['select', 'hand', 'geo'])
    assert.ok(Object.isFrozen(f.interaction.tools))
  } finally { f.close() }
})

test('名字旁写的快捷键和真按的键同出一张表：工具、几何里有自己键的形状、命令；没有键的不写', () => {
  const key = (k, extra = {}) => ({ keys: [k], mod: false, alt: false, shift: false, ...extra })
  assert.deepEqual(canvasShortcutFor({ toolId: 'select' }), key('v'))
  assert.deepEqual(canvasShortcutFor({ toolId: 'draw' }), key('d'))
  assert.deepEqual(canvasShortcutFor({ toolId: 'highlight' }), key('d', { shift: true }))
  assert.deepEqual(canvasShortcutFor({ toolId: 'geo', geo: 'ellipse' }), key('o'))
  assert.deepEqual(canvasShortcutFor({ toolId: 'ai-image' }), key('a'))
  assert.deepEqual(canvasShortcutFor('media-choose'), key('u', { mod: true }))
  assert.deepEqual(canvasShortcutFor({ media: true }), key('u', { mod: true }), '媒体按钮写打开媒体的键')
  assert.deepEqual(canvasShortcutFor('creation-lock'), key('q'))
  for (const none of [{ toolId: 'geo', geo: 'star' }, { toolId: 'arrow' }, { toolId: 'ai-draft' }, 'nothing']) assert.equal(canvasShortcutFor(none), null)
})
