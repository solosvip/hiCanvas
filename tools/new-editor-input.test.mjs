import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { attachCanvasInput } from '../src/new-editor/input.js'

// The window's input on a stand-in window: what reaches the editor for each press (#400).
function setup({ mac }) {
  const sent = [], keys = new EventTarget(), host = new EventTarget()
  const state = { mode: 'idle', overlays: [], camera: { x: 0, y: 0, z: 1 }, interactingEmbedId: null }
  Object.assign(keys, { requestAnimationFrame: () => 1, cancelAnimationFrame() {} })
  Object.assign(host, {
    ownerDocument: { defaultView: keys }, clientWidth: 800, clientHeight: 600, style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {}, contains: () => true,
  })
  const interaction = { state: { get: () => state }, dispatch: input => { sent.push(input) }, setInputContext() {}, setViewport() {} }
  const controls = attachCanvasInput(host, interaction, { mac, onError: error => { throw error } })
  const fire = (type, { owner, ...extra } = {}) => {
    sent.length = 0
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, pressure: 0, clientX: 50, clientY: 40, ctrlKey: false, ...extra,
    })
    if (owner) Object.defineProperty(event, 'target', { value: { closest: selector => selector.includes(`"${owner}"`) ? {} : null } })
    host.dispatchEvent(event)
    return sent.map(({ type, button, buttons, ctrlKey }) => [type, button, buttons, ctrlKey])
  }
  return { fire, dispose: () => controls.dispose() }
}

// Seen in the old app on a synthetic board, 2026-12-04: on a Mac, Control held as the main
// button is pressed is a right press, there and when dragged: what is under it is selected (or
// nothing, on empty ground) for the menu, and nothing is moved or boxed.
test('Mac 上按着 Control 按左键当右键，拖也一样；放开以后再按左键是左键', () => {
  const f = setup({ mac: true })
  try {
    assert.deepEqual(f.fire('pointerdown', { buttons: 1, ctrlKey: true }), [['pointer_down', 2, 2, true]])
    assert.deepEqual(f.fire('pointermove', { button: -1, buttons: 1, ctrlKey: true }), [['pointer_move', -1, 2, true]])
    assert.deepEqual(f.fire('pointerup', { ctrlKey: true }), [['pointer_up', 2, 0, true]])
    assert.deepEqual(f.fire('pointerdown', { buttons: 1 }), [['pointer_down', 0, 1, false]])
    assert.deepEqual(f.fire('pointerup'), [['pointer_up', 0, 0, false]])
  } finally { f.dispose() }
})

test('不是 Mac：Control 加左键照旧是左键（那里 Control 就是 Command）', () => {
  const f = setup({ mac: false })
  try {
    assert.deepEqual(f.fire('pointerdown', { buttons: 1, ctrlKey: true }), [['pointer_down', 0, 1, true]])
    f.fire('pointerup', { ctrlKey: true })
  } finally { f.dispose() }
})

// Seen in the old app, #290: a right press on the words being edited ends the editing and opens
// the menu; a middle press there leaves it on; a left press there is the words' own.
test('按在正在写的字上：右键（含 Mac 上 Control 加左键）交给编辑层结束编辑；左键、中键留给文字', () => {
  const f = setup({ mac: true })
  try {
    assert.deepEqual(f.fire('pointerdown', { owner: 'text-editing', button: 2, buttons: 2 }), [['pointer_down', 2, 2, false]])
    assert.deepEqual(f.fire('pointerup', { button: 2 }), [['pointer_up', 2, 0, false]])
    assert.deepEqual(f.fire('pointerdown', { owner: 'text-editing', buttons: 1, ctrlKey: true }), [['pointer_down', 2, 2, true]])
    assert.deepEqual(f.fire('pointerup', { ctrlKey: true }), [['pointer_up', 2, 0, true]])
    assert.deepEqual(f.fire('pointerdown', { owner: 'text-editing', buttons: 1 }), [])
    assert.deepEqual(f.fire('pointerdown', { owner: 'text-editing', button: 1, buttons: 4 }), [])
    assert.deepEqual(f.fire('pointerdown', { owner: 'text-tools', button: 2, buttons: 2 }), [], '文字工具条上的右键不是画板的')
  } finally { f.dispose() }
})
