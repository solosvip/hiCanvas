// A very long line stays quick to draw and does not fill the memory (#837).
import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { drawFixture } from './draw-fixture.mjs'
import { getStrokeGeometry } from '../renderer/geometry.js'

const at = n => [400 + 300 * Math.sin(n / 40), 300 + 200 * Math.sin(n / 23)]
const placed = shape => shape.props.segments.flatMap(segment => b64Vecs.decodePoints(segment.path))
  .map(p => ({ x: shape.x + p.x, y: shape.y + p.y }))
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < .1
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1]

async function drawn(tool, moves, run, extra = {}) {
  const f = await drawFixture()
  try {
    f.interaction.setTool(tool)
    f.pointer('down', ...at(0), extra)
    const times = []
    for (let n = 1; n <= moves; n++) {
      const from = performance.now()
      f.pointer('move', ...at(n))
      times.push(performance.now() - from)
    }
    await f.pointer('up', ...at(moves), extra)
    await run(f, times)
  } finally { f.close() }
}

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

test('一步的耗时基本不随点数涨：画到3000个点时和500个点时差不到几倍', () => drawn('draw', 3000, (f, times) => {
  const early = middle(times.slice(400, 600)), late = middle(times.slice(2800))
  assert.ok(late < early * 3, `500点时每步${early.toFixed(2)}ms，3000点时${late.toFixed(2)}ms`)
}))

test('画长线时只有最近两版笔画留着轮廓', () => {
  const version = count => {
    const points = Array.from({ length: count }, (_, n) => ({ x: n, y: n % 7, z: .5 }))
    const props = { color: 'black', fill: 'none', dash: 'draw', size: 'm', isComplete: false, isClosed: false, isPen: false, scale: 1, scaleX: 1, scaleY: 1,
      segments: [{ type: 'free', path: b64Vecs.encodePoints(points) }] }
    return { id: 'shape:long', type: 'draw', props }
  }
  // Past the size whose outline is also kept by its content.
  const [one, two, three] = [2100, 2101, 2102].map(version)
  const [first, second, third] = [one, two, three].map(getStrokeGeometry)
  assert.equal(getStrokeGeometry(three), third)
  assert.equal(getStrokeGeometry(two), second)
  assert.notEqual(getStrokeGeometry(one), first)
})

test('还在画的半成品不进按内容共享的缓存，画完的才进', () => {
  const segments = [{ type: 'free', path: b64Vecs.encodePoints([{ x: 0, y: 0, z: .5 }, { x: 40, y: 8, z: .5 }, { x: 90, y: 3, z: .5 }]) }]
  const of = (id, isComplete) => ({ id, type: 'draw', props: {
    color: 'black', fill: 'none', dash: 'draw', size: 'm', isComplete, isClosed: false, isPen: false, scale: 1, scaleX: 1, scaleY: 1, segments,
  } })
  assert.notEqual(getStrokeGeometry(of('shape:a', false)), getStrokeGeometry(of('shape:b', false)))
  assert.equal(getStrokeGeometry(of('shape:c', true)), getStrokeGeometry(of('shape:d', true)))
})
