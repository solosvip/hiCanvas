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

// Saves answered one at a time: `gates[n].ok()` lets the nth through, `gates[n].fail()` refuses it.
function oneByOne() {
  const gates = []
  return { gates, beforeCommit: () => new Promise((ok, fail) => gates.push({ ok, fail: () => fail(new Error('拒收')) })) }
}
const soon = () => new Promise(done => setImmediate(done))
async function answer(gates, n, how = 'ok') {
  // Bounded: a commit that never comes must fail the test, not hang its process.
  for (const until = Date.now() + 5000; !gates[n]; await soon()) assert.ok(Date.now() < until, `等不到第 ${n + 1} 笔提交`)
  gates[n][how]()
  await soon()
}

test('改颜色还没存完、换一个按方向键、颜色那笔被拒：提示留着', async t => {
  const { gates, beforeCommit } = oneByOne()
  const { f } = await selecting(t, { beforeCommit })
  await f.click(140, 130)
  f.interaction.setStyles({ color: 'red' }).catch(() => {})
  await f.click(340, 130)
  f.input({ type: 'key_down', key: 'ArrowRight' })
  f.input({ type: 'key_up', key: 'ArrowRight' })
  await answer(gates, 0, 'fail')
  await answer(gates, 1)
  await f.session.whenIdle()
  assert.equal(stored(f, 'b').x, 301)
  assert.ok(f.interaction.state.get().lastError, '编辑层的提示')
  assert.ok(f.session.state.get().lastError, '运行时的提示')
})

test('拖完马上剪切别的框、拖的那笔被拒：剪切照做，提示留着', async t => {
  const { gates, beforeCommit } = oneByOne()
  const clipboard = { read: async () => null, write: async () => {},
    copyContent: async ({ snapshot, ids, boardId }) => createClipboardContent(snapshot, ids, { boardId }) }
  const { f } = await selecting(t, { beforeCommit, clipboard })
  drag(f, 140, 130, 30, 0).catch(() => {})
  await f.click(340, 130)
  const cut = f.interaction.runAction('cut')
  await answer(gates, 0, 'fail')
  await answer(gates, 1)
  await cut.result
  await f.session.whenIdle()
  assert.equal(stored(f, 'b'), undefined)
  assert.ok(f.interaction.state.get().lastError, '编辑层的提示')
})

test('拖完马上粘贴、读剪贴板时拖的那笔被拒：粘贴照做，提示留着', async t => {
  const { gates, beforeCommit } = oneByOne()
  let copied, open
  const reading = new Promise(done => { open = done })
  const clipboard = { write: async value => { copied = value }, read: async () => { await reading; return copied } }
  const { f } = await selecting(t, { beforeCommit, clipboard })
  await f.click(340, 130)
  await f.interaction.runAction('copy').result
  drag(f, 140, 130, 30, 0).catch(() => {})
  const pasted = f.interaction.runAction('paste')
  await answer(gates, 0, 'fail')
  open()
  await answer(gates, 1)
  await pasted.result
  await f.session.whenIdle()
  assert.equal(Object.values(f.current().store).filter(record => record.typeName === 'shape').length, 4)
  assert.ok(f.interaction.state.get().lastError, '编辑层的提示')
})

test('拖完按撤销、拖的那笔被拒：撤销什么也不做，提示留着', async t => {
  const { gates, beforeCommit } = oneByOne()
  // This fixture's service can undo.
  const f = await creationFixture({ commands: [shape('a', 100, 100)], beforeCommit })
  t.after(() => f.close())
  f.interaction.select('first')
  const dragged = drag(f, 140, 130, 30, 0)
  dragged.catch(() => {})
  const undone = f.key('z', { metaKey: true })
  await answer(gates, 0, 'fail')
  await undone
  await f.session.whenIdle()
  assert.equal(stored(f, 'a').x, 100)
  assert.ok(f.interaction.state.get().lastError)
  assert.ok(f.session.state.get().lastError)
})

const nextColour = f => f.interaction.state.get().styles.next.color
// Box a is chosen and painted one colour after another while nothing is answered yet.
async function painting(t, colours) {
  const { gates, beforeCommit } = oneByOne()
  const { f } = await selecting(t, { beforeCommit })
  await f.click(140, 130)
  for (const color of colours) f.interaction.setStyles({ color }).catch(() => {})
  return { f, gates }
}

test('同一样式连改两次都被拒：下一个图形回到原来的颜色', async t => {
  const { f, gates } = await painting(t, ['red', 'blue'])
  assert.equal(nextColour(f), 'blue')
  await answer(gates, 0, 'fail')
  await f.session.whenIdle()
  assert.deepEqual([at(f, 'a').props.color, nextColour(f)], ['black', 'black'])
})

test('同一样式第一次存上、第二次被拒：下一个图形停在第一次的颜色', async t => {
  const { f, gates } = await painting(t, ['red', 'blue'])
  await answer(gates, 0)
  await answer(gates, 1, 'fail')
  await f.session.whenIdle()
  assert.deepEqual([at(f, 'a').props.color, nextColour(f)], ['red', 'red'])
})

test('存着的时候另选了下一个图形的颜色：先前那笔成不成都不改它', async t => {
  const { f, gates } = await painting(t, ['red'])
  f.interaction.setNextStyles({ color: 'green' })
  f.interaction.setStyles({ color: 'blue' }).catch(() => {})
  await answer(gates, 0)
  await answer(gates, 1, 'fail')
  await f.session.whenIdle()
  assert.equal(nextColour(f), 'green')
})

// Something done to box a whose save is still out, box b chosen meanwhile, then the save refused.
async function refusedAfterChoosingAnother(t, act) {
  const { gates, beforeCommit } = oneByOne()
  const { f } = await selecting(t, { beforeCommit })
  await act(f)
  await f.click(340, 130)
  await answer(gates, 0, 'fail')
  await f.session.whenIdle()
  assert.deepEqual([f.selected(), Object.keys(f.current().store).filter(id => id.startsWith('shape:')).length], [['shape:b'], 3])
}

test('方向键那笔没存上：中间换选的不被改回去', t => refusedAfterChoosingAnother(t, async f => {
  await f.click(140, 130)
  f.input({ type: 'key_down', key: 'ArrowRight' })
  Promise.resolve(f.input({ type: 'key_up', key: 'ArrowRight' })).catch(() => {})
}))

test('改样式那笔没存上：中间换选的不被改回去', t => refusedAfterChoosingAnother(t, async f => {
  await f.click(140, 130)
  f.interaction.setStyles({ color: 'red' }).catch(() => {})
}))

test('按住 Alt 拖出的副本没存上：中间换选的不被改回去', t => refusedAfterChoosingAnother(t, async f => {
  f.pointer('down', 140, 130, { altKey: true })
  f.pointer('move', 140, 230, { altKey: true })
  Promise.resolve(f.pointer('up', 140, 230, { altKey: true })).catch(() => {})
}))

test('打字时改的字号还在存、另选了下一个的字号：存上以后不盖掉另选的', async t => {
  const held = hold()
  const f = await creationFixture({ beforeCommit: held.beforeCommit, commands: [{ type: 'create_shape', id: 'shape:text', shapeType: 'text', text: 'Alpha' }] })
  t.after(() => { held.open(); f.close() })
  f.interaction.editText({ type: 'begin', id: 'shape:text' })
  await f.interaction.setStyles({ size: 'l' })
  const saved = f.interaction.editText({ type: 'finish' })
  f.interaction.setNextStyles({ size: 's' })
  held.open()
  await saved
  await f.session.whenIdle()
  assert.equal(f.interaction.state.get().styles.next.size, 's')
})
