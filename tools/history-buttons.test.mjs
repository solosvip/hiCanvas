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

// #439: the buttons at the top left and in the 操作 panel grey by canRunAction. A save or a drag
// under way does not grey them for that moment (that would take the focus off the button just
// pressed); getActions() still says they cannot run then.
test('按钮变灰看 canRunAction：存盘中照样能做；拖动中不跟着变灰，getActions 照样说不能做；不认识的操作报错', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = await creationFixture({ commands: [shape], beforeCommit: () => gate })
  try {
    const listed = id => f.interaction.getActions().find(action => action.id === id).available
    f.interaction.select('first')
    assert.deepEqual([f.interaction.canRunAction('delete'), listed('delete')], [true, true])
    const saving = f.interaction.runAction('nudge-right')
    assert.equal(f.session.state.get().isSubmitting, true)
    assert.deepEqual([f.interaction.canRunAction('delete'), listed('delete')], [true, true], '存盘中')
    release(); await saving
    f.pointer('down', 150, 150); f.pointer('move', 250, 250)
    assert.notEqual(f.interaction.state.get().mode, 'idle')
    assert.deepEqual([f.interaction.canRunAction('delete'), listed('delete')], [true, false], '拖动中')
    await f.pointer('up', 250, 250)
    assert.throws(() => f.interaction.canRunAction('no-such-action'), { detail: /Unknown action: no-such-action/ })
  } finally { release(); f.close() }
})

// The old app read on 2026-12-05: ⇧L leaves nothing chosen, a click does not choose the locked
// object, so delete and duplicate grey; ⌘A chooses the others.
test('锁定后删除、复制副本变灰，点它也选不中，和旧版一样；选中一个组时 ⌘G 是解组，别的时候是组合', async () => {
  const two = [shape, { ...shape, id: 'shape:b', x: 400 }]
  const f = await creationFixture({ commands: two })
  try {
    const can = () => ['delete', 'duplicate', 'group'].map(id => f.interaction.canRunAction(id))
    assert.equal(f.interaction.groupingAction(), 'group', '什么都没选')
    f.interaction.select('all')
    assert.deepEqual([can(), f.interaction.groupingAction()], [[true, true, true], 'group'])
    await f.interaction.runAction('group')
    assert.deepEqual([can(), f.interaction.groupingAction()], [[true, true, true], 'ungroup'], '一个组')
    await f.interaction.runAction('group')
    await f.click(150, 150)
    await f.interaction.runAction('toggle-lock')
    assert.ok(f.session.store.get('shape:a').isLocked)
    assert.deepEqual(can().slice(0, 2), [false, false], '锁定以后')
    f.wait(); await f.click(150, 150)
    assert.deepEqual([f.interaction.state.get().selectedIds, can().slice(0, 2)], [[], [false, false]], '点锁定的对象')
    f.interaction.select('all')
    assert.deepEqual([f.interaction.state.get().selectedIds, can().slice(0, 2)], [['shape:b'], [true, true]], '⌘A 选中别的')
  } finally { f.close() }
})

// #460: an undo or redo that makes or takes apart a group chooses what came back, as the old app does
// (it keeps the choice in its history; this one reads it from what the step changed, ADR 0019).
test('撤销、重做组合和解组以后，选中跟着回来的东西：组回来选组，组拆开选里面的，和旧版一样', async () => {
  const f = await creationFixture({ commands: ['a', 'b', 'c'].map((name, i) => ({
    type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x: 100 + i * 250, y: 100, props: { w: 160, h: 110 },
  })) })
  try {
    const chosen = () => [...f.interaction.state.get().selectedIds].sort()
    const three = ['shape:a', 'shape:b', 'shape:c']
    f.interaction.select('all')
    await f.interaction.runAction('group')
    const [group] = chosen()
    assert.equal(f.session.store.get(group).type, 'group')
    await f.interaction.undo(); assert.deepEqual(chosen(), three, '撤销组合：三个形状选着')
    await f.interaction.redo(); assert.deepEqual(chosen(), [group], '重做组合：组选着')
    await f.interaction.runAction('group'); assert.deepEqual(chosen(), three, '解组')
    await f.interaction.undo(); assert.deepEqual(chosen(), [group], '撤销解组：组选着')
    f.interaction.select('clear')
    await f.interaction.redo(); assert.deepEqual(chosen(), three, '重做解组：中间换过选中也一样')
    f.interaction.select('first')
    await f.interaction.runAction('nudge-right'); await f.interaction.undo()
    assert.equal(chosen().length, 1, '别的改动的撤销不动选中')
  } finally { f.close() }
})
