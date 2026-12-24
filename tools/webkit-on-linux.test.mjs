import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { canvasesByProcessor } from './webkit-on-linux.mjs'

// The page's side by itself, on canvases that say what they were asked for. That the pages and canvases the checks read
// are drawn at all is seen by every check that reads a pixel.
test('页面里的二维画布都改由处理器画，写明的要求照旧，别的画布不动 (#918)', () => {
  const asked = []
  class HTMLCanvasElement {
    getContext(...given) {
      asked.push([this, ...given])
      return `画布 ${given[0]}`
    }
  }
  class OffscreenCanvas {
    getContext(...given) {
      asked.push([this, ...given])
      return `离屏 ${given[0]}`
    }
  }
  runInNewContext(`(${canvasesByProcessor})()`, { HTMLCanvasElement, OffscreenCanvas })
  const onPage = new HTMLCanvasElement(), offscreen = new OffscreenCanvas()
  assert.deepEqual([onPage.getContext('2d'), offscreen.getContext('2d')], ['画布 2d', '离屏 2d'])
  onPage.getContext('2d', { alpha: false })
  onPage.getContext('webgl2', { antialias: false })
  const given = asked.map(([canvas, type, settings]) => [canvas === onPage ? '页上' : '离屏', type, { ...settings }])
  assert.deepEqual(given, [
    ['页上', '2d', { willReadFrequently: true }], ['离屏', '2d', { willReadFrequently: true }],
    ['页上', '2d', { alpha: false, willReadFrequently: true }], ['页上', 'webgl2', { antialias: false }],
  ])
})
