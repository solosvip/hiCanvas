import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { placeTextToolbar } from '../renderer/text-toolbar-position.js'
import { textToolbarStyle } from '../renderer/text-toolbar-style.js'

const view = { w: 1280, h: 800 }, bar = { w: 220, h: 40, gap: 8, margin: 16 }
const place = (x, y, w, h, options) => placeTextToolbar({ x, y, w, h }, view, { ...bar, ...options })

// Legacy native placement, 2026-11-30: 8 above the selection, centred, whole
// pixels, at least 16 from every edge of the canvas.
test('浮动栏在选区正上方居中、落在整像素，离四边至少 16', () => {
  assert.deepEqual(place(500, 400, 100, 30), { x: 440, y: 352 })
  assert.deepEqual(place(500.4, 400.6, 100.3, 30), { x: 441, y: 353 })
  assert.deepEqual(place(0, 400, 20, 30), { x: 16, y: 352 })
  assert.deepEqual(place(1270, 400, 20, 30), { x: 1044, y: 352 })
})

test('上方放不下时放到下方，不压住文字；上下都放不下才贴边', () => {
  assert.deepEqual(place(500, 60, 100, 30), { x: 440, y: 98 })
  assert.equal(place(500, 64, 100, 30).y, 16); assert.equal(place(500, 63, 100, 30).y, 101)
  assert.equal(place(500, 10, 100, 780).y, 16)
  assert.equal(place(500, 790, 100, 400).y, 742)
})

test('选区移出画面就收起，正在填的链接地址不收', () => {
  for (const box of [[-300, 400, 100, 30], [1300, 400, 100, 30], [500, -60, 100, 30], [500, 820, 100, 30]]) {
    assert.equal(place(...box), null)
    const kept = place(...box, { stay: true, panelWidth: 232 })
    assert.ok(kept.x >= 16 && kept.x + 232 <= 1264 && kept.y >= 16 && kept.y + 40 <= 784, JSON.stringify(kept))
  }
  assert.ok(place(-90, 400, 100, 30))
})

test('链接面板从浮动栏的左端开始，不随自己的宽度挪动，靠右时退回画面内', () => {
  assert.equal(place(500, 400, 100, 30, { panelWidth: 232 }).x, place(500, 400, 100, 30).x)
  assert.equal(place(1270, 400, 20, 30, { panelWidth: 232 }).x, 1280 - 16 - 232)
})

test('浮动栏样式只引用设计令牌', () => {
  const body = textToolbarStyle.replace(/var\(--[\w-]+\)/g, '')
  assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b|\d(?:px|em|rem|ms|s)\b/i)
})
