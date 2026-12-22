import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { createCanvasStore } from '../model/index.js'
import { createScene } from '../renderer/scene.js'
import { CanvasWorld, carried, isHeavy, manyShapes, reaches } from '../renderer/world.js'

// The store coalesces its notifications into frames.
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
// Where a point of the board shows: the world's own transform, then the carrier's over it.
const shown = (p, drawn, now, ratio) => {
  const [x, y, scale] = (carried(drawn, now, ratio) ?? 'translate(0px, 0px) scale(1)').match(/-?[\d.]+(?:e-?\d+)?/g).map(Number)
  return [x + scale * drawn.z * (p[0] + drawn.x), y + scale * drawn.z * (p[1] + drawn.y)]
}
const belongs = (p, { x, y, z }) => [z * (p[0] + x), z * (p[1] + y)]

test('大画板移动时：托着的画面和按新视角重画的落在同一处（#727）', () => {
  const drawn = { x: 120.5, y: -40.25, z: .8 }
  for (const now of [{ x: 300, y: 12, z: 1.1 }, { x: -80.3, y: 9.7, z: .55 }, { x: 120.5, y: -40.25, z: 1.2 }]) {
    for (const p of [[0, 0], [1234, -567], [-3000, 4000]]) shown(p, drawn, now).forEach((value, i) => assert.ok(Math.abs(value - belongs(p, now)[i]) < 1e-6))
  }
})

test('大画板只平移不缩放时，画面落在整个屏幕像素上，字不发糊，偏差不到半个像素（#727）', () => {
  const drawn = { x: 0, y: 0, z: .37 }, now = { x: 33.3, y: -71.9, z: .37 }
  for (const ratio of [1, 2]) {
    const [x, y, scale] = carried(drawn, now, ratio).match(/-?[\d.]+/g).map(Number)
    assert.equal(scale, 1)
    for (const value of [x, y]) assert.ok(Number.isInteger(value * ratio))
    shown([500, 500], drawn, now, ratio).forEach((value, i) => assert.ok(Math.abs(value - belongs([500, 500], now)[i]) <= .5 / ratio + 1e-9))
  }
  assert.equal(carried(now, { ...now }), null, '没动就不挪')
})

test('放大或缩小超过一半就当场重画，不拿糊的画面硬撑（#727）', () => {
  const at = z => ({ x: 0, y: 0, z })
  assert.ok(reaches(at(1), at(1.5)) && reaches(at(1.5), at(1)))
  assert.ok(!reaches(at(1), at(1.51)) && !reaches(at(1.51), at(1)))
})

const board = count => new Map([['page:page', Array.from({ length: count - 1 }, (_, i) => `shape:${i}`)], ['shape:0', ['shape:inside']]])
const world = (count, camera) => {
  // The real scene of an empty board, told it has that many: what is looked at is only how the world is placed.
  const scene = createScene(createCanvasStore())
  const many = { ...scene, children: atom('children', board(count)), ids: () => [] }
  try {
    return renderToStaticMarkup(h(CanvasWorld, { camera: atom('camera', camera), scene: many }))
  } finally { scene.dispose() }
}

test('元素不多的画板照旧直接画，不单独成层；元素多的才托着走（#727）', () => {
  assert.equal(isHeavy(board(manyShapes)), false)
  assert.equal(isHeavy(board(manyShapes + 1)), true, '画框里的元素也算')
  const camera = { x: 5, y: 6, z: 2 }, light = world(manyShapes, camera), heavy = world(manyShapes + 1, camera)
  for (const html of [light, heavy]) assert.match(html, /data-renderer-world="" style="[^"]*transform:scale\(2\) translate\(5px, 6px\)"/)
  assert.doesNotMatch(light, /will-change|transform:none/)
  assert.match(heavy, /data-renderer-carrier="" style="[^"]*will-change:transform;transform:none"/)
})
