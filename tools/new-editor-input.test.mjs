import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { attachCanvasInput } from '../src/new-editor/input.js'

// The window's input on a stand-in window: what reaches the editor for each press (#400).
function setup({ mac }) {
  const sent = [], keys = new EventTarget(), host = new EventTarget(), dragged = []
  const state = { mode: 'idle', overlays: [], camera: { x: 0, y: 0, z: 1 }, interactingEmbedId: null, textEditing: null }
  let focused = 0
  Object.assign(keys, { requestAnimationFrame: () => 1, cancelAnimationFrame() {} })
  Object.assign(host, {
    ownerDocument: { defaultView: keys }, clientWidth: 800, clientHeight: 600, style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {}, contains: () => true, focus: () => { focused++ },
  })
  const interaction = {
    state: { get: () => state }, dispatch: input => { sent.push(input) }, setInputContext() {}, setViewport() {},
    beginToolDrag: options => { dragged.push(options) },
  }
  const controls = attachCanvasInput(host, interaction, { mac, onError: error => { throw error } })
  const event = (type, { owner, ...extra } = {}) => {
    const value = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, pressure: 0, clientX: 50, clientY: 40, ctrlKey: false, ...extra,
    })
    if (owner) Object.defineProperty(value, 'target', { value: { closest: selector => selector.includes(`"${owner}"`) ? {} : null } })
    return value
  }
  const fire = (type, extra, target = host) => {
    sent.length = 0
    target.dispatchEvent(event(type, extra))
    return sent.map(({ type, button, buttons, ctrlKey }) => [type, button, buttons, ctrlKey])
  }
  return {
    fire, state, dragged, focused: () => focused, keys, dispose: () => controls.dispose(),
    dragTool: extra => { sent.length = 0; controls.beginToolDrag(event('pointerdown', extra), { toolId: 'geo' }); return sent.length },
  }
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

// Ended any other way than by letting go, a Control press leaves nothing behind: the next plain
// press is a left one again.
test('Control 当右键的那一下被取消、失去捕获或窗口失焦以后，再按左键还是左键', () => {
  const f = setup({ mac: true })
  try {
    for (const end of [() => f.fire('pointercancel'), () => f.fire('lostpointercapture'), () => f.fire('blur', {}, f.keys)]) {
      f.fire('pointerdown', { buttons: 1, ctrlKey: true })
      end()
      assert.deepEqual(f.fire('pointerdown', { buttons: 1 }), [['pointer_down', 0, 1, false]])
      f.fire('pointerup')
    }
  } finally { f.dispose() }
})

// A middle press beside the words being written leaves them with the keys, so typing goes on
// (the old app keeps the writing on but takes the keys away; feature list difference, #400).
test('写字时按中键不把键盘从字上拿走；别的时候按下照旧把键盘交给画板', () => {
  const f = setup({ mac: true })
  try {
    f.state.textEditing = { id: 'shape:a' }
    f.fire('pointerdown', { button: 1, buttons: 4 })
    f.fire('pointerup', { button: 1 })
    assert.equal(f.focused(), 0)
    f.fire('pointerdown', { buttons: 1 })
    f.fire('pointerup')
    f.state.textEditing = null
    f.fire('pointerdown', { button: 1, buttons: 4 })
    f.fire('pointerup', { button: 1 })
    assert.equal(f.focused(), 2)
  } finally { f.dispose() }
})

test('从工具条按右键（Mac 上按着 Control）不拖出工具；按左键照常拖出', () => {
  const f = setup({ mac: true })
  try {
    assert.equal(f.dragTool({ button: 2, buttons: 2 }), 0)
    assert.equal(f.dragTool({ buttons: 1, ctrlKey: true }), 0)
    assert.deepEqual(f.dragged, [])
    assert.equal(f.dragTool({ buttons: 1 }), 1)
    assert.deepEqual(f.dragged, [{ toolId: 'geo' }])
  } finally { f.dispose() }
})
