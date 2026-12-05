import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { mountCanvasMinimap } from '../renderer/index.js'

// #454: the minimap's box for the view rounds its corners as the old one's, measured on it at 28
// sizes (2026-12-05): a fifth of the box's shorter side, at most the token's 3.6. Far from the
// content the box is small, and a fixed radius made it a pill.
function corners(viewportBounds) {
  const radii = [], frames = []
  const context = { setTransform() {}, clearRect() {}, beginPath() {}, rect() {}, drawImage() {}, fillRect() {}, fill() {},
    roundRect(x, y, w, h, radius) { radii.push(radius) } }
  const createElement = () => ({
    dataset: {}, setAttribute() {}, remove() {}, getContext: () => context, getBoundingClientRect: () => ({ width: 152, height: 88 }),
  })
  const defaultView = { devicePixelRatio: 2, requestAnimationFrame: callback => frames.push(callback), cancelAnimationFrame() {},
    getComputedStyle: () => ({ getPropertyValue: name => name === '--radius-minimap-viewport' ? '3.6px' : '#000' }) }
  const store = createCanvasStore()
  store.loadStoreSnapshot(executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 0, y: 0 }]).snapshot)
  const pageId = store.allRecords().find(record => record.typeName === 'page').id
  const map = mountCanvasMinimap({ ownerDocument: { defaultView, createElement }, append() {} }, { store, pageId })
  map.setView({ pageBounds: { x: 0, y: 0, w: 500, h: 200 }, scale: .3, offset: { x: 0, y: 0 }, viewportBounds })
  for (const callback of frames.splice(0)) callback()
  map.unmount()
  return radii
}

test('视野框大时圆角是令牌的 3.6，不再大', () => {
  assert.deepEqual(corners({ x: 10, y: 10, w: 77, h: 48 }), [3.6])
  assert.deepEqual(corners({ x: 10, y: 10, w: 29, h: 18 }), [3.6])
})

test('视野框小时圆角是短边的五分之一，不会画成胶囊形', () => {
  assert.deepEqual(corners({ x: 10, y: 10, w: 12, h: 7 }), [1.4])
  assert.deepEqual(corners({ x: 10, y: 10, w: 7, h: 4 }), [0.8])
  assert.deepEqual(corners({ x: 10, y: 10, w: 4, h: 10 }), [0.8], '竖着的框按宽算')
})
