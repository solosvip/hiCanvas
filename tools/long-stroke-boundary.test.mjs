// Where one piece of a long line ends and the next begins: right at 601 points, and drawn on with Shift (#837).
import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { drawn } from './long-stroke-fixture.mjs'

const placed = shape => shape.props.segments.flatMap(segment => b64Vecs.decodePoints(segment.path))
  .map(p => ({ x: shape.x + p.x, y: shape.y + p.y }))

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
