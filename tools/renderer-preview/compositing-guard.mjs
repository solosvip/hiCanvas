import assert from 'node:assert/strict'
import { compositedLayers } from '../webkit-inspect.mjs'

const nextFrames = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))'

// #836: a drawing of the board under the camera's scale that is a layer of its own is made at 100% and magnified,
// so what is on it turns soft when zoomed in: only one that holds nothing but videos and framed pages may be. For
// a board with a video on it; the video's layer is found too, or finding no drawing among the layers would prove
// nothing.
export async function checkWorldsNotLayered(window) {
  const layers = await compositedLayers(window.playwright)
  assert.ok(layers.some(layer => layer.tag === 'VIDEO'), `没有取得视频的合成层，拒绝空测通过：${JSON.stringify(layers)}`)
  const worlds = layers.filter(layer => layer.mixed)
  assert.equal(worlds.length, 0, `装着别的东西的带缩放层单独成层了，放大后会糊：${JSON.stringify(worlds)}`)
}

// Static geo/text/image fixtures should share their paint layer. A trivial 3D
// camera translation can promote the first shape and a chain of overlapping
// siblings even though their computed transforms still look two-dimensional.
export async function checkShapeCompositing(window, expectedCount) {
  const evaluate = code => window.webContents.executeJavaScript(code)
  const count = await evaluate("document.querySelectorAll('[data-shape-id]').length")
  assert.equal(count, expectedCount, '合成层检查没有加载完整的合成画板')
  // Nudge the preview's session camera and restore it before inspection, so the layers are those of a
  // board that has moved; shape records stay put.
  await evaluate(`(async () => {
    const view = window.__HICANVAS_RENDERER_PREVIEW__, original = view.getCamera();
    try { view.resetCamera({ ...original, x: original.x + 1 }); await ${nextFrames} }
    finally { view.resetCamera(original); await ${nextFrames} }
    if (JSON.stringify(view.getCamera()) !== JSON.stringify(original)) throw new Error('合成层检查未恢复视角');
  })()`)
  // A shape made to composite has to be found among the layers, or finding none would prove nothing.
  await evaluate(`(() => { const node = document.createElement('div'); node.dataset.shapeId = 'shape:compositing-proof';
    node.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;background:red;will-change:transform';
    document.body.append(node); return ${nextFrames} })()`)
  const proof = await compositedLayers(window.playwright)
  await evaluate(`(document.querySelector('[data-shape-id="shape:compositing-proof"]').remove(), ${nextFrames})`)
  assert.ok(proof.some(layer => layer.shape === 'shape:compositing-proof'), '没有取得实际合成层，拒绝空测通过')
  const layers = await compositedLayers(window.playwright)
  const shapes = layers.filter(layer => layer.shape)
  assert.equal(shapes.length, 0, `静态形状被拆成独立合成层：${JSON.stringify(shapes)}`)
  return { totalLayers: layers.length, independentlyCompositedShapes: shapes.length }
}
