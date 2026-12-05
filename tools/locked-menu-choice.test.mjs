import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

// #482: what is locked is chosen by the right press, for the menu, as in the old app on 2026-12-05:
// only outlined, nothing in it can be changed but its lock, and it is dropped once the menu shuts,
// or once the menu's row it was shut for has run.
const geo = (name, x, y, props = {}, extra = {}) => ({
  type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props }, ...extra,
})
const lock = name => ({ type: 'update', id: `shape:${name}`, changes: { isLocked: true } })
const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 700, y: 100, props: { w: 300, h: 240 } }
const inner = geo('inner', 60, 60, { w: 80, h: 60 }, { parentId: 'shape:frame' })
const image = { type: 'create_shape', id: 'shape:image', shapeType: 'image', x: 100, y: 450, props: { w: 160, h: 110 } }
const board = [geo('a', 100, 100), geo('b', 400, 100), frame, inner, image, lock('a'), lock('frame'), lock('image')]
let time = 0
const input = (f, value) => f.interaction.dispatch({ time: time += 16, ...value })
const press = (f, x, y, button = 0) => {
  const held = { pointerId: 1, pointerType: 'mouse', button }
  input(f, { type: 'pointer_down', point: { x, y }, buttons: button === 2 ? 2 : 1, ...held })
  input(f, { type: 'pointer_up', point: { x, y }, buttons: 0, ...held })
}
const rightClick = (f, x, y) => { press(f, x, y, 2); input(f, { type: 'context_menu', point: { x, y } }) }
const key = (f, k, extra = {}) => { input(f, { type: 'key_down', key: k, code: k, ...extra }); input(f, { type: 'key_up', key: k, code: k, ...extra }) }
const chosen = f => f.interaction.state.get().selectedIds
const record = (f, id) => f.previewShapes().find(r => r.id === `shape:${id}`)
const can = (f, ...ids) => Object.fromEntries(ids.map(id => [id, f.interaction.canRunAction(id)]))
const fixture = (commands = board, extra = {}) => creationFixture({ commands, clipboard: { read: async () => ({}), write: async () => {} }, ...extra })

test('右键选中锁定的对象，只描轮廓、没有框和手柄，能做的只有复制和解锁；左键照旧选不中', async () => {
  const f = await fixture()
  try {
    press(f, 180, 155)
    assert.deepEqual(chosen(f), [], '左键选不中')
    rightClick(f, 180, 155)
    assert.deepEqual([chosen(f), Boolean(f.interaction.getContextMenu())], [['shape:a'], true])
    const { overlays } = f.interaction.state.get()
    assert.equal(overlays.some(o => o.kind === 'selection'), false, '没有框和手柄')
    assert.deepEqual(overlays.find(o => o.kind === 'outline')?.ids, ['shape:a'], '描它的轮廓')
    const editing = ['cut', 'delete', 'duplicate', 'nudge-right', 'flip-x', 'align-left', 'group', 'reorder-forward']
    assert.deepEqual(can(f, 'copy', 'toggle-lock', ...editing), { copy: true, 'toggle-lock': true, ...Object.fromEntries(editing.map(id => [id, false])) })
    assert.equal(f.interaction.getContextMenu().arrange, false)
    assert.notEqual(f.interaction.getFlatten().status, 'ready', '扁平化不做锁定的（有意差异）')
    assert.equal(f.interaction.getLinks().target, null, '链接改不了')
  } finally { f.close() }
})

test('菜单关上，锁定的就不选了：Esc、界面关、左键按一下；原来选中的别的也不回来', async () => {
  const f = await fixture()
  try {
    rightClick(f, 180, 155); key(f, 'Escape')
    assert.deepEqual([chosen(f), f.interaction.getContextMenu()], [[], null], 'Esc')
    rightClick(f, 180, 155); f.interaction.closeContextMenu()
    assert.deepEqual(chosen(f), [], '界面关上')
    rightClick(f, 180, 155); press(f, 1200, 700)
    assert.deepEqual([chosen(f), f.interaction.getContextMenu()], [[], null], '左键按空处')
    press(f, 480, 155); rightClick(f, 180, 155)
    assert.deepEqual(chosen(f), ['shape:a'], '先选着别的，右键锁定的只选它')
    f.interaction.closeContextMenu()
    assert.deepEqual(chosen(f), [])
  } finally { f.close() }
})

test('菜单里解锁：关菜单去做这一行时还选着它，解开后照旧选中；锁定以后不选（同 ⇧L）', async () => {
  const f = await fixture()
  try {
    rightClick(f, 180, 155)
    f.interaction.closeContextMenu({ running: true })
    assert.deepEqual([chosen(f), f.interaction.getContextMenu()], [['shape:a'], null], '要做的一行还没做，先留着')
    const unlocked = f.interaction.runAction('toggle-lock')
    f.interaction.closeContextMenu()
    await unlocked
    assert.deepEqual([chosen(f), record(f, 'a').isLocked], [['shape:a'], false])
    await f.interaction.runAction('toggle-lock')
    assert.deepEqual([chosen(f), record(f, 'a').isLocked], [[], true])
  } finally { f.close() }
})

test('菜单里复制锁定的：关上菜单、不选了，复制照样完成', async () => {
  const writes = []
  const f = await fixture(board, { clipboard: { read: async () => ({}), write: async value => { writes.push(value) } } })
  try {
    rightClick(f, 180, 155)
    f.interaction.closeContextMenu({ running: true })
    const copied = f.interaction.runAction('copy')
    f.interaction.closeContextMenu()
    assert.deepEqual(chosen(f), [])
    assert.equal((await copied).status, 'copied')
    assert.equal(writes.length, 1)
  } finally { f.close() }
})

test('锁定画框里的：右键选中它本身、能复制不能解锁；画框里空处是画框；左键都选不中', async () => {
  const f = await fixture()
  try {
    rightClick(f, 800, 190)
    assert.deepEqual(chosen(f), ['shape:inner'])
    assert.deepEqual(can(f, 'copy', 'toggle-lock', 'delete'), { copy: true, 'toggle-lock': false, delete: false })
    key(f, 'Escape')
    rightClick(f, 950, 300)
    assert.deepEqual(chosen(f), ['shape:frame'])
    assert.deepEqual(can(f, 'copy', 'toggle-lock', 'fit-frame', 'remove-frame'), { copy: true, 'toggle-lock': true, 'fit-frame': false, 'remove-frame': false })
    key(f, 'Escape'); press(f, 800, 190)
    assert.deepEqual(chosen(f), [])
  } finally { f.close() }
})

test('锁定的组：右键组里的对象选中整个组', async () => {
  const group = { type: 'group_shapes', ids: ['shape:c', 'shape:d'], groupId: 'shape:g' }
  const f = await fixture([geo('c', 100, 100), geo('d', 300, 100), group, lock('g')])
  try {
    rightClick(f, 180, 155)
    assert.deepEqual(chosen(f), ['shape:g'])
    key(f, 'Enter')
    assert.deepEqual([chosen(f), f.interaction.state.get().focusedGroupId], [['shape:g'], 'page:page'], 'Enter 不进组')
  } finally { f.close() }
})

test('画板拿着键时，选中锁定的也按不动：方向键、删除、Enter 不裁剪', async () => {
  const f = await fixture()
  try {
    rightClick(f, 180, 155)
    for (const k of ['ArrowRight', 'Backspace', 'Delete']) key(f, k)
    assert.deepEqual([record(f, 'a').x, Boolean(record(f, 'a'))], [100, true])
    key(f, 'Escape'); rightClick(f, 180, 505)
    assert.deepEqual(chosen(f), ['shape:image'])
    key(f, 'Enter')
    assert.equal(f.interaction.state.get().croppingId ?? null, null)
    key(f, 'Escape'); rightClick(f, 180, 155); key(f, 'Enter')
    assert.equal(f.interaction.state.get().textEditing ?? null, null, '图形不进打字')
  } finally { f.close() }
})

test('菜单开着再右键没锁的对象：选它；Esc 只关菜单、它照旧选中（旧版连它也不选，有意差异）', async () => {
  const f = await fixture()
  try {
    rightClick(f, 180, 155); rightClick(f, 480, 155)
    assert.deepEqual(chosen(f), ['shape:b'])
    key(f, 'Escape')
    assert.deepEqual(chosen(f), ['shape:b'])
  } finally { f.close() }
})
