import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from '../server/test-helpers.mjs'
import { drawOnBoard } from './renderer-preview/board-draw.mjs'

const box = (id, x) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y: 0, props: { w: 100, h: 80 } })

// A board of the real service. `before` runs ahead of each write the drawing sends, as a window saving just then does.
async function board(t, before = () => {}) {
  const { api } = await fixture(t)
  const straight = async (...asked) => (await api(...asked)).body
  const { conversation } = await straight('/api/conversations/open', 'POST', { createNew: true, title: '合成画板' })
  const at = `?conversation=${conversation.id}`
  let writes = 0
  const said = async (path, ...rest) => {
    if (path.startsWith('/api/canvas/operations')) await before(++writes, operations => drawOnBoard(straight, at, operations))
    return straight(path, ...rest)
  }
  return {
    draw: operations => drawOnBoard(said, at, operations),
    drawn: async () => Object.keys((await straight(`/api/canvas${at}`)).snapshot.store).filter(id => id.startsWith('shape:')).sort(),
    writes: () => writes,
  }
}

test('画上了就返回，画板上真有这样东西', async t => {
  const it = await board(t)
  assert.equal((await it.draw([box('a', 0)])).ok, true)
  assert.deepEqual(await it.drawn(), ['shape:a'])
  assert.equal(it.writes(), 1)
})

test('窗口刚好抢先存了一笔：重读一次再画，两样都在', async t => {
  const it = await board(t, (write, other) => write === 1 && other([box('window', 300)]))
  await it.draw([box('a', 0)])
  assert.deepEqual(await it.drawn(), ['shape:a', 'shape:window'])
  assert.equal(it.writes(), 2)
})

test('每次都被抢先：试五次后报错，不一直等下去', async t => {
  const it = await board(t, (write, other) => other([box(`window${write}`, 300 * write)]))
  await assert.rejects(it.draw([box('a', 0)]), /合成画板没画上.*revision-conflict/)
  assert.equal(it.writes(), 5)
})

test('因为别的缘故被拒：当场报错，不重试', async t => {
  const it = await board(t)
  await assert.rejects(it.draw([{ type: 'no_such_operation' }]), /合成画板没画上/)
  assert.equal(it.writes(), 1)
})
