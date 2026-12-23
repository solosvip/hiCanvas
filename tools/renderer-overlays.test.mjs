import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { CanvasOverlays, checkedOverlays } from '../renderer/overlays.js'

const show = (items, camera, ratio = 2) => {
  globalThis.devicePixelRatio = ratio
  try {
    return renderToStaticMarkup(createElement(CanvasOverlays, { camera: atom('camera', camera), overlays: atom('overlays', checkedOverlays(items)) }))
  } finally { delete globalThis.devicePixelRatio }
}
const points = [{ x: 10.3, y: 20 }, { x: 40.3, y: 25 }], line = { start: points[0], end: points[1], points }
const every = [
  { kind: 'marquee', bounds: { x: 1, y: 2, w: 30, h: 40 } },
  { kind: 'crop', id: 'shape:a', bounds: { x: 1, y: 2, w: 30, h: 40 }, image: { src: 'data:,', x: -5, y: -6, w: 60, h: 70, flipX: true } },
  { kind: 'crop', id: 'shape:b', bounds: { x: 1, y: 2, w: 30, h: 40 }, image: { src: 'data:,', x: 0, y: 0, w: 60, h: 70, isAnimated: true, playing: false } },
  { kind: 'scribble', points }, { kind: 'eraser', ids: [], points }, { kind: 'laser', id: 'laser:1', points },
  { kind: 'snap-guides', bounds: { x: 0, y: 0, w: 1, h: 1 }, lines: [line] },
  { kind: 'snap', id: 'shape:c', bounds: { x: 0, y: 0, w: 1, h: 1 }, handles: [{ id: 'start', kind: 'vertex', x: 5, y: 6 }] },
]

// #878: what WebKit draws in a layer under a scale it draws at 100% and magnifies.
test('画板上临时画的东西没有一样是放大出来的：放到 400%，都按显示的大小画', () => {
  const html = show(every, { x: 0, y: 0, z: 4 })
  assert.equal((html.match(/data-overlay-kind/g) || []).length, every.length)
  const scales = html.match(/scale[XY]?\([^)]*\)/g).filter(one => one !== 'scaleY(.25)')
  assert.deepEqual(scales, ['scale(-1,1)', 'scale(1,1)'], '只有翻转的图和吸附线压细用到缩放')
  assert.match(html, /<img [^>]*left:-20px;top:-24px;width:240px;height:280px/)
  assert.match(html, /<canvas [^>]*width:240px;height:280px/)
  assert.match(html, /data-connection-handle="start"[^>]*translate3d\(20px,24px,0\) translate\(-50%,-50%\)/)
})

test('跟着画板走时落在整像素上：两倍屏是半个点，一倍屏是一个点', () => {
  const camera = { x: 10.13, y: -3.37, z: 1.5 }
  assert.match(show([], camera), /data-canvas-overlays=""/)
  assert.match(show([], camera), /translate3d\(15px,-5px,0\)/)
  assert.match(show([], { x: 10.2, y: 0, z: 1.5 }), /translate3d\(15.5px,0px,0\)/)
  assert.match(show([], { x: 10.2, y: 0, z: 1.5 }, 1), /translate3d\(15px,0px,0\)/)
})

test('往左上拖着框选：右边、下边那两条停着不动，不会来回跳一个像素', () => {
  const far = new Set()
  for (let step = 0; step < 40; step++) {
    const x = 100 - step * .37, y = 80 - step * .29
    const html = show([{ kind: 'marquee', bounds: { x, y, w: 200.2 - x, h: 160.4 - y } }], { x: 0, y: 0, z: 1.7 })
    const box = /data-overlay-kind="marquee"[^>]*width:([\d.]+)px;height:([\d.]+)px;transform:translate3d\(([\d.]+)px,([\d.]+)px/
    const [w, h, left, top] = html.match(box).slice(1).map(Number)
    for (const value of [w, h, left, top]) assert.equal(value * 2 % 1, 0, `${value} 不在整像素上`)
    far.add(`${left + w},${top + h}`)
  }
  assert.equal(far.size, 1)
})

test('笔迹往左上长时，已经画下的不动：每一点始终在它该在的地方', () => {
  for (let step = 0; step < 40; step++) {
    const start = { x: 50 - step * .37, y: 40 - step * .29 }
    const html = show([{ kind: 'laser', id: 'laser:1', points: [start, { x: 60.3, y: 70.1 }] }], { x: 0, y: 0, z: 1.7 })
    const [left, top, x, y] = html.match(/translate3d\(([\d.]+)px,([\d.]+)px,0\)"><path d="M[\d.]+,[\d.]+ L([\d.]+),([\d.]+)"/).slice(1).map(Number)
    assert.ok(Math.abs(left + x - 60.3 * 1.7) < 1e-9 && Math.abs(top + y - 70.1 * 1.7) < 1e-9)
    assert.ok(Number.isInteger(left) && Number.isInteger(top))
  }
})
