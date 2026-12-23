import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SnapGuides, checkedSnapGuides } from '../renderer/snap-guides.js'

test('吸附线、刻度和叉形锚点按显示的大小画在自己的一层里，粗细照旧版 1.5 像素（#846）', () => {
  const item = checkedSnapGuides({ bounds: { x: 0, y: 0, w: 300, h: 100 }, lines: [
    { start: { x: 10, y: 20 }, end: { x: 310, y: 20 }, points: [{ x: 10, y: 20 }], ticks: [{ x: 160, y: 20 }] }] })
  const html = renderToStaticMarkup(createElement(SnapGuides, { item, zoom: 4 }))
  // 外层按画板缩放放大 4 倍，这里先缩回来，里面的长度就都是屏幕上的像素。
  assert.match(html, /^<div data-overlay-kind="snap-guides" [^>]*transform:translate3d\(0,0,0\) scale\(0.25\)"/)
  assert.match(html, /data-snap-guide="" [^>]*width:1200px;[^>]*translate\(40px,80px\) rotate\(0rad\)/)
  assert.match(html, /data-snap-tick="" [^>]*translate\(640px,80px\)"/)
  assert.match(html, /data-snap-marker="" [^>]*translate\(40px,80px\)"/)
  assert.equal(html.match(/translate3d|scale\(/g).length, 2)
  // 系统把盒子凑成整像素：1.5 高的会画成 2。所以每一条都画成 4 倍高（6，整数）再缩到四分之一，正好 1.5，居中。
  const drawn = html.match(/height:calc\(var\(--spacing-overlay-outline-stroke\) \* 4\)/g)
  const centred = html.match(/translateY\(calc\(var\(--spacing-overlay-outline-stroke\) \/ -2\)\) scaleY\(\.25\)/g)
  assert.equal(drawn.length, 4)
  assert.equal(centred.length, 4)
})
