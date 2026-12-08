import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { mountCanvasMinimap } from '../renderer/index.js'

// What a program fault in the renderer or the content channel carries: which part, and in English what went wrong (#545).
const unknownTheme = { code: 'theme', detail: /^The theme must be light or dark\./ }
const unmountedMinimap = { code: 'minimap', detail: /^The minimap has been unmounted\./ }

// A canvas that writes down its fills, and a page whose tokens follow the mark on it.
function harness(options) {
  const fills = [], frames = [], canvases = []
  const context = layer => ({ setTransform() {}, clearRect() {}, beginPath() {}, rect() {}, roundRect() {}, drawImage() {}, fillRect() { fills.push([layer, this.fillStyle]) }, fill() { fills.push([layer, this.fillStyle]) } })
  const createElement = () => {
    const layer = canvases.length ? 'boxes' : 'screen', own = context(layer)
    const canvas = { dataset: {}, setAttribute() {}, remove() {}, getContext: () => own, getBoundingClientRect: () => ({ width: 152, height: 88 }) }
    canvases.push(canvas); return canvas
  }
  const defaultView = { devicePixelRatio: 2, requestAnimationFrame: callback => frames.push(callback), cancelAnimationFrame() {},
    getComputedStyle: canvas => ({ getPropertyValue: name => name.startsWith('--radius') ? '4px' : `${canvas.dataset.canvasTheme} ${name.replace('--color-minimap-', '')}` }) }
  const store = createCanvasStore()
  store.loadStoreSnapshot(executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 0, y: 0 }, { type: 'create_shape', id: 'shape:b', shapeType: 'geo', x: 300, y: 0 }]).snapshot)
  const map = mountCanvasMinimap({ ownerDocument: { defaultView, createElement }, append() {} }, { store, pageId: store.allRecords().find(record => record.typeName === 'page').id, ...options })
  map.setView({ pageBounds: { x: 0, y: 0, w: 500, h: 200 }, scale: .3, offset: { x: 0, y: 0 }, viewportBounds: { x: 0, y: 0, w: 100, h: 60 } }, ['shape:a'])
  return { map, canvas: canvases[0], waiting: () => frames.length, frame() { fills.length = 0; for (const callback of frames.splice(0)) callback(); return fills.map(([layer, color]) => `${layer}: ${color}`) } }
}
const drawn = theme => [`boxes: ${theme} background`, `boxes: ${theme} shape`, `boxes: ${theme} selected`, `screen: ${theme} viewport`]

test('小地图按主题取色；切换后重新取色、连缓存的方块一起重画，同一个主题不重画', () => {
  const h = harness()
  assert.deepEqual(h.frame(), drawn('light'))
  h.map.setTheme('dark'); assert.equal(h.waiting(), 1); assert.deepEqual(h.frame(), drawn('dark'))
  h.map.setTheme('dark'); assert.equal(h.waiting(), 0)
  h.map.setTheme('light'); assert.deepEqual(h.frame(), drawn('light'))
  assert.throws(() => h.map.setTheme('system'), unknownTheme); assert.equal(h.canvas.dataset.canvasTheme, 'light'); assert.equal(h.waiting(), 0)
  h.map.unmount(); assert.throws(() => h.map.setTheme('dark'), unmountedMinimap)
})

test('小地图可以直接以深色打开；认不得的主题拒绝', () => {
  assert.deepEqual(harness({ theme: 'dark' }).frame(), drawn('dark'))
  assert.throws(() => harness({ theme: 'system' }), unknownTheme)
})
