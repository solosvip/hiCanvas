// What the person does next is not lost while the change before it is still being saved (#805,
// #794). Every commit is held until `open`; each action must show at once and be saved in order.
import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { toRichText } from '@tldraw/tlschema'
import { createClipboardContent } from '../engine/index.js'
import { selectionFixture, shape } from './selection-fixture.mjs'
import { creationFixture } from './creation-test-fixture.mjs'

function hold() {
  let open
  const gate = new Promise(resolve => { open = resolve })
  return { beforeCommit: () => gate, open }
}
const at = (f, id) => f.session.store.get(`shape:${id}`)
const stored = (f, id) => f.current().store[`shape:${id}`]
// Drags the box at (x, y) by (dx, dy); the promise of its save.
function drag(f, x, y, dx, dy) {
  f.pointer('down', x, y)
  f.pointer('move', x + dx, y + dy)
  return f.pointer('up', x + dx, y + dy)
}

async function selecting(t, options) {
  const held = hold()
  const f = await selectionFixture([shape('a', 100, 100), shape('b', 300, 100), shape('c', 200, 260)], { beforeCommit: held.beforeCommit, ...options })
  t.after(() => { held.open(); f.close() })
  const done = async () => { held.open(); await f.session.whenIdle() }
  return { f, done }
}

test('拖完马上按删除：当场没了，挪动和删除按先后存上', async t => {
  const { f, done } = await selecting(t)
  drag(f, 140, 130, 30, 0)
  f.input({ type: 'key_down', key: 'Delete' })
  assert.equal(at(f, 'a'), undefined)
  await done()
  assert.deepEqual([f.commits.length, stored(f, 'a')], [2, undefined])
})

test('拖完马上拖另一个：两个都到位', async t => {
  const { f, done } = await selecting(t)
  drag(f, 140, 130, 30, 0)
  drag(f, 340, 130, 0, 40)
  assert.deepEqual([at(f, 'a').x, at(f, 'b').y], [130, 140])
  await done()
  assert.deepEqual([stored(f, 'a').x, stored(f, 'b').y, f.commits.length], [130, 140, 2])
})

test('拖完马上用方向键挪：接着挪，存成下一笔', async t => {
  const { f, done } = await selecting(t)
  drag(f, 140, 130, 30, 0)
  f.input({ type: 'key_down', key: 'ArrowRight' })
  f.input({ type: 'key_up', key: 'ArrowRight' })
  assert.equal(at(f, 'a').x, 131)
  await done()
  assert.deepEqual([stored(f, 'a').x, f.commits.length], [131, 2])
})

test('拖完马上点选别的：选中的马上换过去', async t => {
  const { f, done } = await selecting(t)
  drag(f, 140, 130, 30, 0)
  await f.click(340, 130)
  assert.deepEqual(f.selected(), ['shape:b'])
  await done()
  assert.deepEqual([f.selected(), f.commits.length], [['shape:b'], 1])
})

test('拖完马上点工具条：按钮可点，删除和改样式都做成', async t => {
  const { f, done } = await selecting(t)
  drag(f, 140, 130, 30, 0)
  assert.equal(f.interaction.canRunAction('delete'), true)
  f.interaction.setStyles({ color: 'red' })
  f.interaction.runAction('duplicate')
  assert.equal(at(f, 'a').props.color, 'red')
  assert.notDeepEqual(f.selected(), ['shape:a'])
  await done()
  assert.deepEqual([stored(f, 'a').props.color, f.commits.length], ['red', 3])
})

test('拖完马上粘贴：贴出来的排在后面存上', async t => {
  let copied
  const { f, done } = await selecting(t, { clipboard: { write: async value => { copied = value }, read: async () => copied } })
  await f.click(340, 130)
  await f.input({ type: 'key_down', key: 'c', metaKey: true })
  drag(f, 140, 130, 30, 0)
  const before = Object.keys(f.current().store).length
  const pasted = f.input({ type: 'key_down', key: 'v', metaKey: true })
  await done()
  await pasted
  await f.session.whenIdle()
  assert.equal(stored(f, 'a').x, 130)
  assert.equal(Object.keys(f.current().store).length, before + 1)
})

test('要服务代做的复制：等刚拖完的存上再交给它', async t => {
  let seen, box
  const clipboard = {
    read: async () => null, write: async () => {},
    copyContent: async ({ snapshot, ids, boardId }) => { seen = stored(box, 'a').x; return createClipboardContent(snapshot, ids, { boardId }) },
  }
  const { f, done } = await selecting(t, { clipboard })
  box = f
  drag(f, 140, 130, 30, 0)
  const copied = f.input({ type: 'key_down', key: 'c', metaKey: true })
  assert.equal(seen, undefined, '还没存完，先不交')
  await done()
  await copied
  assert.equal(seen, 130)
})

test('连着拖十下：一下不丢，各存一笔', async t => {
  const { f, done } = await selecting(t)
  for (let i = 0; i < 10; i++) drag(f, 140 + i * 10, 130, 10, 0)
  assert.equal(at(f, 'a').x, 200)
  await done()
  assert.deepEqual([stored(f, 'a').x, f.commits.length], [200, 10])
})

test('拖完马上打字：进得了编辑，字存上', async t => {
  const held = hold()
  const geo = { type: 'create_shape', id: 'shape:geo', shapeType: 'geo', x: 200, y: 200, props: { w: 250, h: 250, fill: 'solid' } }
  const f = await creationFixture({ beforeCommit: held.beforeCommit, commands: [geo] })
  t.after(() => { held.open(); f.close() })
  drag(f, 300, 300, 50, 0)
  await f.click(350, 300)
  await f.click(350, 300)
  assert.equal(f.interaction.state.get().textEditing?.id, 'shape:geo')
  f.interaction.editText({ type: 'update', content: toRichText('马上打字') })
  const saved = f.key('Enter', { metaKey: true })
  held.open()
  await saved
  await f.session.whenIdle()
  assert.equal(f.commits.length, 2)
  assert.match(JSON.stringify(f.session.store.get('shape:geo').props.richText), /马上打字/)
})

test('画完一笔马上按 N：工具当场换成便签（#794）', async t => {
  const held = hold()
  const f = await creationFixture({ beforeCommit: held.beforeCommit })
  t.after(() => { held.open(); f.close() })
  f.key('d')
  f.pointer('down', 300, 300)
  const saved = f.pointer('up', 300, 300)
  assert.equal(f.session.state.get().isSubmitting, true)
  f.key('n')
  assert.equal(f.interaction.state.get().toolId, 'note')
  held.open()
  await saved
  assert.equal(f.commits.length, 1)
})
