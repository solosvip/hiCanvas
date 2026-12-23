import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { attachCanvasInput } from '../src/new-editor/input.js'
import { createClickCounter } from '../engine/interaction/click-count.js'
import { normalizeInput } from '../engine/interaction/input.js'
import { createLongPress } from '../engine/interaction/long-press.js'

// The window's input on a stand-in window: what reaches the editor for each press (#400).
function setup({ mac, leavesKey, document = {} }) {
  const sent = [], keys = new EventTarget(), host = new EventTarget(), dragged = [], contexts = []
  const state = { mode: 'idle', overlays: [], camera: { x: 0, y: 0, z: 1 }, interactingEmbedId: null, textEditing: null }
  let focused = 0
  Object.assign(keys, { requestAnimationFrame: () => 1, cancelAnimationFrame() {} })
  Object.assign(host, {
    ownerDocument: { defaultView: keys, ...document }, clientWidth: 800, clientHeight: 600, style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {}, contains: () => true, focus: () => { focused++ },
  })
  const interaction = {
    // The board takes every key it hears.
    state: { get: () => state }, dispatch: input => { sent.push(input); return input.type.startsWith('key_') || undefined },
    setInputContext: context => { contexts.push(context) }, setViewport() {},
    beginToolDrag: options => { dragged.push(options) },
  }
  const controls = attachCanvasInput(host, interaction, { mac, leavesKey, onError: error => { throw error } })
  // `at`: when the event says it happened.
  const event = (type, { owner, at, ...extra } = {}) => {
    const value = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, pressure: 0, clientX: 50, clientY: 40, ctrlKey: false, ...extra,
    })
    // A target inside an element owning its input (`owner`): the nearest such element answers.
    const inside = selector => selector.includes(`"${owner}"`) || selector === '[data-canvas-input-owner]'
    if (owner) Object.defineProperty(value, 'target', { value: { closest: selector => inside(selector) ? { getAttribute: () => owner } : null } })
    if (at !== undefined) Object.defineProperty(value, 'timeStamp', { value: at })
    return value
  }
  const fire = (type, extra, target = host) => {
    sent.length = 0
    target.dispatchEvent(event(type, extra))
    return sent.map(({ type, button, buttons, ctrlKey }) => [type, button, buttons, ctrlKey])
  }
  return {
    fire, sent, frame: time => controls.dispatch({ type: 'frame', time }),
    state, dragged, contexts, focused: () => focused, keys, dispose: () => controls.dispose(),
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

// The play bar under a film (#510), as the old one's on 2026-12-06: a press on it is the bar's, the
// board hearing nothing of it, and so are the keys while it has them; a right press there still opens
// the board's menu, what is chosen left as it is (the editing layer's context_menu), and the wheel still
// moves the view. On a video the board's menu does not open, as before.
test('影片播放条：按下和键盘是播放条的；右键照样开画板菜单，滚轮照样挪画面', () => {
  const f = setup({ mac: false })
  try {
    assert.deepEqual(f.fire('pointerdown', { owner: 'film', buttons: 1 }), [])
    assert.deepEqual(f.fire('pointerup', { owner: 'film' }), [])
    assert.deepEqual(f.fire('pointermove', { owner: 'film' }).map(([type]) => type), ['pointer_leave'])
    assert.deepEqual(f.fire('contextmenu', { owner: 'film', button: 2 }).map(([type]) => type), ['context_menu'])
    assert.deepEqual(f.fire('contextmenu', { owner: 'video', button: 2 }), [])
    assert.deepEqual(f.fire('wheel', { owner: 'film', deltaY: 120, deltaX: 0, deltaMode: 0 }).map(([type]) => type), ['wheel'])
    f.contexts.length = 0
    f.fire('keydown', { owner: 'film', key: 'r', code: 'KeyR' }, f.keys)
    assert.equal(f.contexts.at(-1).owner, 'form', '按过播放条以后按 R 不换工具，同旧版')
  } finally { f.dispose() }
})

// The Swift shell's ⌘V (#635): a key the page leaves to the shell's menu reaches neither the board nor
// stops the menu; its key up, and every other key, go to the board as before.
test('留给外壳菜单的键（Swift 外壳的 ⌘V）不进画板、也不拦着菜单；别的键照旧', () => {
  const f = setup({ mac: true, leavesKey: event => event.metaKey && event.key === 'v' })
  try {
    const down = (key, extra = {}) => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key, code: `Key${key.toUpperCase()}`, metaKey: true, ...extra })
      f.keys.dispatchEvent(event)
      return event.defaultPrevented
    }
    assert.equal(down('v'), false)
    assert.equal(down('c'), true)
    assert.equal(down('v', { metaKey: false }), true)
    assert.deepEqual(f.fire('keyup', { key: 'v', metaKey: true }, f.keys).map(([type]) => type), ['key_up'])
  } finally { f.dispose() }
})

// #723: with 设置 open and its empty ground pressed, nothing has the keys but the page; Backspace deleted
// what was selected on the board behind it.
test('设置窗口或画板菜单开着、没有东西拿着焦点时，按键不归后面的画板；关掉以后照旧归画板 (#723)', () => {
  const body = { closest: () => null }, open = new Set()
  const document = { body, activeElement: body, querySelector: selectors => selectors.split(', ').find(selector => open.has(selector)) ?? null }
  const f = setup({ mac: true, document })
  const pressed = target => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Backspace', code: 'Backspace' })
    Object.defineProperty(event, 'target', { value: target })
    f.keys.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true, 'WebKit 会拿没人接的删除键当后退')
    return f.contexts.at(-1).owner
  }
  try {
    assert.equal(pressed(body), 'canvas')
    for (const window of ['[role="dialog"][aria-modal="true"]', '[role="dialog"]:popover-open']) {
      open.add(window)
      assert.equal(pressed(body), 'menu', window)
      open.delete(window)
      assert.equal(pressed(body), 'canvas', window)
    }
  } finally { f.dispose() }
})

// #814: in WebKit a press on a button leaves the keys with the page. Esc with the model list open went to
// the board as well as to the list, and the board let the frame go, panel and all.
test('从按钮点开的下拉或菜单开着、焦点还在页面上时，按键不归后面的画板；关掉以后照旧归画板 (#814)', () => {
  const body = { closest: () => null }, open = new Set()
  const document = { body, activeElement: body, querySelector: selectors => selectors.split(', ').find(selector => open.has(selector)) ?? null }
  const f = setup({ mac: true, document })
  const pressed = () => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape', code: 'Escape' })
    Object.defineProperty(event, 'target', { value: body })
    f.keys.dispatchEvent(event)
    return f.contexts.at(-1).owner
  }
  try {
    assert.equal(pressed(), 'canvas')
    for (const list of ['[aria-haspopup="listbox"][aria-expanded="true"]', '[aria-haspopup="menu"][aria-expanded="true"]']) {
      open.add(list)
      assert.equal(pressed(), 'menu', list)
      open.delete(list)
      assert.equal(pressed(), 'canvas', list)
    }
  } finally { f.dispose() }
})

test('删除键：在能打字的地方照常删字；在按钮、勾选框上不让浏览器拿去后退，别的键不管 (#723)', () => {
  const f = setup({ mac: true, leavesKey: () => true })
  // A stand-in for an element: what of the selector's kinds it is.
  const element = kind => ({ closest: selector => kind === 'field' && selector.startsWith('textarea') ? {} : null })
  const kept = (kind, key) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, code: key })
    Object.defineProperty(event, 'target', { value: element(kind) })
    f.keys.dispatchEvent(event)
    return event.defaultPrevented
  }
  try {
    assert.deepEqual([kept('field', 'Backspace'), kept('button', 'Backspace'), kept('button', 'Tab')], [false, true, false])
  } finally { f.dispose() }
})

// The editor's time never goes back, so a frame that ran before a press was delivered raises the press's
// time to the frame's. How quick the person was is judged by when the events themselves happened (#747).
function clicking() {
  const f = setup({ mac: false }), count = createClickCounter()
  // One press and release at these times of their own; the clicks the editor counts for the press.
  const click = (down, up = down + 10) => {
    const [clicks] = [['pointerdown', down, 1], ['pointerup', up, 0]].map(([type, at, buttons]) => {
      f.fire(type, { at, buttons })
      return f.sent.map(input => count(normalizeInput(input)).clickCount)[0]
    })
    return clicks
  }
  return { ...f, click }
}

test('画面忙着先跑了一帧，第二下的时间被抬高：两下本身隔得近，仍算双击（#747）', () => {
  const f = clicking()
  try {
    assert.equal(f.click(100), 1)
    f.frame(1100)
    assert.equal(f.click(200), 2)
  } finally { f.dispose() }
})

test('两下真的隔了超过 400 毫秒，时间被同一帧抬到一起也不算双击（#747）', () => {
  const f = clicking()
  try {
    f.frame(3000)
    assert.equal(f.click(2000), 1)
    assert.equal(f.click(2600), 1)
  } finally { f.dispose() }
})

// Seen on a GitHub Mac, 2026-12-22 (#760): a page stuck for 1.3 s was then given a press and, one frame
// later, its release, 1 ms apart as they happened. That frame took the press for one held half a second,
// and the click for a drag. Waiting is counted from when the editor is given the press.
test('页面卡住以后才收到的按下，不把卡住的时间算成按住不放；真按住半秒仍开始拖（#760）', () => {
  const f = setup({ mac: false }), press = createLongPress()
  let clock = 9584
  f.keys.performance = { now: () => clock }
  const give = (type, at) => {
    f.fire(type, { at, buttons: type === 'pointerdown' ? 1 : 0 })
    const input = normalizeInput(f.sent[0])
    press.observe(input, true)
    return [input.time, input.eventTime]
  }
  try {
    f.frame(8316)
    assert.deepEqual(give('pointerdown', 8303), [9584, 8303])
    assert.equal(press.due(9600), false)
    assert.deepEqual(give('pointerup', 8304), [9584, 8304])
    assert.equal(press.waiting, false)
    clock = 20000
    give('pointerdown', 19999)
    assert.deepEqual([20100, 20200, 20300, 20400, 20499, 20500].map(press.due), [false, false, false, false, false, true])
  } finally { f.dispose() }
})
