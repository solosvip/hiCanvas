import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

// #981: in the studio interface a plain press chooses what is locked, and it stays as unable to be
// changed as when the right press chose it (#482). The default interface keeps the old rule.
const geo = (name, x, y, props = {}, extra = {}) => ({
  type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props }, ...extra,
})
const lock = name => ({ type: 'update', id: `shape:${name}`, changes: { isLocked: true } })
const board = [geo('a', 100, 100), geo('b', 400, 100), lock('a')]
const clipboard = { read: async () => ({}), write: async () => {} }
const fixture = (options = {}) => creationFixture({ commands: board, clipboard, ...options })
const press = (f, x, y, button = 0) => {
  const held = { pointerId: 1, pointerType: 'mouse', button, buttons: button === 2 ? 2 : 1 }
  f.pointer('down', x, y, held)
  return f.pointer('up', x, y, { ...held, buttons: 0 })
}
const rightClick = (f, x, y) => { press(f, x, y, 2); return f.menu(x, y) }
const drag = async (f, [x0, y0], [x1, y1]) => {
  f.pointer('down', x0, y0)
  f.pointer('move', x1, y1)
  return f.pointer('up', x1, y1)
}
const key = (f, k, extra = {}) => {
  f.key(k, { code: k, ...extra })
  f.key(k, { code: k, ...extra }, 'key_up')
}
const chosen = f => f.interaction.state.get().selectedIds
const record = (f, id) => f.previewShapes().find(r => r.id === `shape:${id}`)
const can = (f, ...ids) => Object.fromEntries(ids.map(id => [id, f.interaction.canRunAction(id)]))

test('开关打开：左键点锁住的东西就选中，只描轮廓、没有框和手柄，能解锁不能改', async () => {
  const f = await fixture({ selectLocked: true })
  try {
    await press(f, 180, 155)
    const state = f.interaction.state.get()
    assert.deepEqual([chosen(f), state.selectionLocked, Boolean(f.interaction.getContextMenu())], [['shape:a'], true, false])
    const { overlays } = state
    assert.equal(overlays.some(o => o.kind === 'selection'), false, '没有框和手柄')
    assert.deepEqual(overlays.find(o => o.kind === 'outline')?.ids, ['shape:a'], '描它的轮廓')
    assert.deepEqual(f.interaction.getChosen(), [{ id: 'shape:a', type: 'geo', written: false, editable: false }])
    const editing = ['cut', 'delete', 'duplicate', 'nudge-right', 'flip-x', 'align-left', 'group', 'reorder-forward']
    assert.deepEqual(can(f, 'copy', 'toggle-lock', ...editing), { copy: true, 'toggle-lock': true, ...Object.fromEntries(editing.map(id => [id, false])) })
    await f.interaction.runAction('toggle-lock')
    assert.deepEqual([chosen(f), record(f, 'a').isLocked], [['shape:a'], false], '能解锁')
  } finally { f.close() }
})

test('开关打开：选中锁住的拖不走、删不掉、方向键推不动，缩放旋转没有手柄', async () => {
  const f = await fixture({ selectLocked: true })
  try {
    await press(f, 180, 155)
    assert.deepEqual(chosen(f), ['shape:a'])
    await drag(f, [180, 155], [260, 200])
    assert.deepEqual([record(f, 'a').x, record(f, 'a').y], [100, 100], '拖不动')
    assert.equal(f.commits.length, 0, '没有提交')
    await press(f, 180, 155)
    for (const k of ['Backspace', 'Delete', 'ArrowRight', 'ArrowDown']) key(f, k)
    assert.deepEqual([record(f, 'a')?.x, record(f, 'a')?.y], [100, 100], '删不掉也推不动')
    assert.ok(record(f, 'a'), '还在')
    assert.equal(f.commits.length, 0)
    assert.deepEqual(can(f, 'delete', 'nudge-right', 'rotate-clockwise', 'rotate-quarter', 'enlarge'),
      { delete: false, 'nudge-right': false, 'rotate-clockwise': false, 'rotate-quarter': false, enlarge: false })
    await press(f, 1200, 700)
    assert.deepEqual(chosen(f), [], '点空处放掉')
  } finally { f.close() }
})

test('开关打开：从锁住的实心东西上按住拖照旧是框选，点一下才选中它', async () => {
  const f = await fixture({ selectLocked: true, commands: [geo('a', 100, 100, { fill: 'solid' }), geo('b', 400, 100), lock('a')] })
  try {
    await drag(f, [130, 130], [600, 230])
    assert.deepEqual(chosen(f), ['shape:b'], '框到没锁的 b')
    assert.deepEqual([record(f, 'a').x, record(f, 'a').y], [100, 100])
    await press(f, 130, 130)
    assert.deepEqual(chosen(f), ['shape:a'])
  } finally { f.close() }
})

test('开关不打开：左键点锁住的东西选不中，和现在一样；右键照旧能选', async () => {
  const f = await fixture()
  try {
    await press(f, 180, 155)
    assert.deepEqual(chosen(f), [], '左键选不中')
    rightClick(f, 180, 155)
    assert.deepEqual([chosen(f), Boolean(f.interaction.getContextMenu())], [['shape:a'], true])
  } finally { f.close() }
})

test('开关打开也不改框选和全选：锁住的不进框选，也不进全选', async () => {
  const f = await fixture({ selectLocked: true })
  try {
    f.pointer('down', 80, 80)
    f.pointer('move', 300, 150)
    f.pointer('move', 600, 230)
    await f.pointer('up', 600, 230)
    assert.deepEqual(chosen(f), ['shape:b'], '框选只框到没锁的 b')
    f.interaction.select('clear')
    f.interaction.select('all')
    assert.deepEqual(chosen(f), ['shape:b'], '全选也不含锁住的 a')
  } finally { f.close() }
})
