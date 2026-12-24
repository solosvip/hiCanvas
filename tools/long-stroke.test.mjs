// A very long line stays quick to draw and does not fill the memory (#837).
import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { getStrokeGeometry } from '../renderer/geometry.js'
import { drawn } from './long-stroke-fixture.mjs'

const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1]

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
