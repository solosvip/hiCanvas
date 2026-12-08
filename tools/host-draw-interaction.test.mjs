import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { drawInteraction } from '../src/new-editor/draw-interaction.js'

// What the host gives the renderer each time the interaction's state changes, the board's cursor
// among it (#519): the one the editing layer says, its turn and all, for the app and the preview
// page alike (before, only the preview page put one on its canvas).
const base = {
  theme: 'light', language: 'zh-cn', reduceMotion: false, camera: { x: 0, y: 0, z: 1 }, overlays: [], textEditing: null, interactingEmbedId: null,
  toolId: 'select', temporaryTool: null, mode: 'idle', handleCursor: null, cursorRotation: 0,
}
const drawn = extra => {
  const calls = {}
  const renderer = new Proxy({}, { get: (target, name) => value => { calls[name] = value } })
  const interaction = { state: { get: () => ({ ...base, ...extra }) }, getLinks: () => ({ items: [] }) }
  drawInteraction(renderer, interaction)
  return calls
}

test('画布的光标跟着编辑层：选择时看指针下面，抓手、拖着画面、画东西的工具各有各的', () => {
  assert.deepEqual(drawn({}).setCursor, { kind: 'default', rotation: 0 })
  assert.deepEqual(drawn({ handleCursor: 'resize', cursorRotation: 1 }).setCursor, { kind: 'resize', rotation: 1 }, '改大小带着角度')
  assert.deepEqual(drawn({ handleCursor: 'rotate', cursorRotation: 2 }).setCursor, { kind: 'rotate', rotation: 2 })
  assert.deepEqual(drawn({ toolId: 'hand' }).setCursor, { kind: 'grab', rotation: 0 })
  assert.deepEqual(drawn({ toolId: 'hand', mode: 'panning' }).setCursor, { kind: 'grabbing', rotation: 0 })
  assert.deepEqual(drawn({ toolId: 'draw' }).setCursor, { kind: 'cross', rotation: 0 })
  const all = drawn({})
  assert.deepEqual(Object.keys(all).sort(), ['setCamera', 'setCursor', 'setEmbedInteraction', 'setLanguage', 'setOverlays', 'setReduceMotion',
    'setShapeLinks', 'setTextEditing', 'setTheme', 'setVideoInteraction'], '别的照旧都交给渲染层')
  assert.equal(all.setLanguage, 'zh-cn', '界面语言也交给渲染层（#545）')
})
