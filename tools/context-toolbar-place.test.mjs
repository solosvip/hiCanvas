import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { placeContextToolbar, screenBox } from '../ui/context-toolbar-place.js'

// #443: where the old toolbar over a chosen image was read to go on 2026-12-05 (1440 × 900, the
// bar 388 × 40), held for the new one.
const view = { w: 1440, h: 900 }, bar = { w: 388, h: 40 }, metrics = { gap: 8, edge: 16 }
const place = (x, y, w = 160, h = 110) => placeContextToolbar({ x, y, w, h }, bar, view, metrics)

test('跟着选中的工具条：在选中框正上方 8 处居中，取整到整像素，同旧版读数', () => {
  assert.deepEqual(place(780.125, 580.125), { x: 666, y: 532 })
  assert.deepEqual(placeContextToolbar({ x: 838.388, y: 568.391, w: 172.064, h: 118.294 }, bar, view, metrics), { x: 730, y: 520 })
  assert.deepEqual(place(600, 839.661), { x: 486, y: 792 }, '图片下半截出了窗口也照样在它上方')
})

test('离窗口边至少 16：贴上边时盖在图片上、不翻到下面；左右两边同样', () => {
  for (const top of [30.424, 0.845, -38.865, 59.542]) assert.deepEqual(place(600, top), { x: 486, y: 16 }, `${top}`)
  assert.deepEqual(place(-59.491, 399.737), { x: 16, y: 352 })
  assert.deepEqual(place(1358.905, 400), { x: 1036, y: 352 })
})

test('选中框整个在窗口外时不显示；露出一点就显示', () => {
  assert.equal(place(600, 919.628), null)
  assert.equal(place(600, -110), null)
  assert.equal(place(-160, 300), null)
  assert.equal(place(1440, 300), null)
  assert.equal(placeContextToolbar(null, bar, view, metrics), null)
  assert.deepEqual(place(600, 899), { x: 486, y: 851 })
})

test('画板上的框到屏幕：加上相机再乘缩放；转过的框取四个角外面的正框', () => {
  assert.deepEqual(screenBox({ x: 10, y: 20, w: 100, h: 50 }, 0, { x: 5, y: -10, z: 2 }), { x: 30, y: 20, w: 200, h: 100 })
  const turned = screenBox({ x: 0, y: 0, w: 100, h: 50 }, Math.PI / 2, { x: 0, y: 0, z: 1 })
  for (const [key, value] of Object.entries({ x: -50, y: 0, w: 50, h: 100 })) assert.ok(Math.abs(turned[key] - value) < 1e-9, key)
})
