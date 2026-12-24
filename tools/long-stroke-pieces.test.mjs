// A very long line is kept as pieces of 601 points, joined end to end (#837).
import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { drawFixture } from './draw-fixture.mjs'
import { at, drawn } from './long-stroke-fixture.mjs'

const placed = shape => shape.props.segments.flatMap(segment => b64Vecs.decodePoints(segment.path))
  .map(p => ({ x: shape.x + p.x, y: shape.y + p.y }))
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < .1

test('每条满601个点另起一条：从上一条的末点接着画，点一个不差，一次撤销全撤', () => drawn('draw', 1500, async f => {
  const pieces = f.shapes().sort((a, b) => a.index < b.index ? -1 : 1)
  assert.deepEqual(pieces.map(shape => placed(shape).length), [601, 601, 301])
  assert.ok(pieces.every(shape => shape.props.isComplete))
  for (let i = 1; i < pieces.length; i++) {
    const end = placed(pieces[i - 1]).at(-1), begin = placed(pieces[i])[0]
    assert.ok(Math.hypot(end.x - begin.x, end.y - begin.y) < .001, `第${i}处接口差${Math.hypot(end.x - begin.x, end.y - begin.y)}`)
  }
  const whole = pieces.flatMap((shape, i) => placed(shape).slice(i ? 1 : 0))
  assert.equal(whole.length, 1501)
  whole.forEach((p, n) => assert.ok(near(p, { x: at(n)[0], y: at(n)[1] }), `第${n}个点`))
  assert.equal(f.commits.length, 1)
  await f.interaction.undo()
  assert.deepEqual(f.shapes(), [])
}))

test('转了九十度的画框里画长线：分出的每一条都接在指针走过的地方', async () => {
  const turned = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 900, y: 0, rotation: Math.PI / 2, props: { w: 800, h: 800 } }
  const f = await drawFixture([turned])
  try {
    f.interaction.setTool('draw')
    f.pointer('down', ...at(0))
    for (let n = 1; n <= 1300; n++) f.pointer('move', ...at(n))
    await f.pointer('up', ...at(1300))
    const pieces = f.shapes()
    assert.deepEqual(pieces.map(shape => [shape.parentId, placed(shape).length]), [['shape:frame', 601], ['shape:frame', 601], ['shape:frame', 101]])
    // Back from the frame's own directions to the board's.
    const onBoard = p => ({ x: 900 - p.y, y: p.x })
    pieces.flatMap((shape, i) => placed(shape).slice(i ? 1 : 0))
      .forEach((p, n) => assert.ok(near(onBoard(p), { x: at(n)[0], y: at(n)[1] }), `第${n}个点`))
  } finally { f.close() }
})

test('按着Shift接着画：接的是最后一条', () => drawn('draw', 700, async f => {
  const [first, second] = structuredClone(f.shapes())
  f.pointer('down', 900, 700, { shiftKey: true })
  await f.pointer('up', 900, 700, { shiftKey: true })
  assert.equal(f.shapes().length, 2)
  assert.equal(f.shapes()[0].props.segments[0].path, first.props.segments[0].path)
  assert.equal(f.shapes()[1].id, second.id)
  assert.ok(f.shapes()[1].props.segments.length > second.props.segments.length)
}, { shiftKey: true }))

// Legacy saves the same pieces on either side of the boundary; released right on it, it also leaves
// a line of one point there, which this does not.
test('分段的临界处和旧版一样：601个点一条，再多挪一步才有第二条', async () => {
  const sizes = moves => drawn('draw', moves, f => assert.deepEqual(f.shapes().map(shape => placed(shape).length).sort((a, b) => b - a),
    moves > 600 ? [601, 2] : [moves + 1]))
  for (const moves of [599, 600, 601]) await sizes(moves)
})
