// A move given up just as the next one begins: the pointer is down again and has not moved yet (#827).
import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { board } from './held-input-fixture.mjs'

// `a` moved 60 to the right and let go, the answer held, and pressed again where it is now.
async function pressedAgain(t) {
  const b = await board(t)
  b.hold()
  b.drag(140, 130, 60, 0)
  assert.equal(b.at('a').x, 160)
  b.f.wait()
  b.f.pointer('down', 200, 130)
  return b
}
const saved = (f, id) => f.current().store[`shape:${id}`]?.x

test('前一笔挪动被退回时正按着同一个框：接着拖，从退回后的位置算起', async t => {
  const { f, at, chosen, refuse, done } = await pressedAgain(t)
  await refuse()
  assert.equal(at('a').x, 100)
  f.pointer('move', 230, 130)
  assert.equal(at('a').x, 130)
  await f.pointer('up', 230, 130)
  await done()
  assert.equal(saved(f, 'a'), 130)
  assert.deepEqual(chosen(), ['a'])
  await f.interaction.undo()
  assert.equal(saved(f, 'a'), 100)
})

test('几个一起挪的也一样，按住不动半秒再拖也一样', async t => {
  const { f, at, chosen, press, drag, hold, refuse, done } = await board(t)
  press('a', { metaKey: true })
  hold()
  drag(140, 130, 60, 0)
  f.wait()
  f.pointer('down', 200, 130)
  await refuse()
  f.frame(600)
  f.pointer('move', 230, 150)
  await f.pointer('up', 230, 150)
  await done()
  assert.deepEqual(['a', 'b', 'c'].map(id => [at(id).x, at(id).y]), [[130, 120], [330, 120], [230, 280]])
  assert.deepEqual(chosen().sort(), ['a', 'b', 'c'])
})

test('前一笔和别人的改动撞上、被放弃了：从别人放的位置接着拖', async t => {
  const { f, at, open, done } = await pressedAgain(t)
  await f.remote([{ type: 'update', id: 'shape:a', changes: { x: 500 } }], false)
  await open()
  assert.equal(at('a').x, 500)
  f.pointer('move', 230, 130)
  await f.pointer('up', 230, 130)
  await done()
  assert.equal(saved(f, 'a'), 530)
})

test('按着的是刚复制出来、没存上的那个：它没了，什么也不拖，照旧说一声', async t => {
  const { f, at, hold, refuse, done } = await board(t)
  const count = f.shapes().length
  hold()
  f.pointer('down', 140, 130)
  f.pointer('move', 540, 430, { altKey: true })
  f.pointer('up', 540, 430, { altKey: true }).catch(() => {})
  assert.equal(f.previewShapes().length, count + 1)
  f.wait()
  f.pointer('down', 540, 430)
  await refuse()
  assert.equal(f.previewShapes().length, count)
  assert.throws(() => f.pointer('move', 570, 430), { code: 'conflict' })
  await f.pointer('up', 570, 430)
  await done()
  assert.equal(f.shapes().length, count)
  assert.equal(at('a').x, 100)
  assert.equal(f.session.state.get().isGestureActive, false)
})
