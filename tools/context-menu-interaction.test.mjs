import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { attachCanvasInput } from '../src/new-editor/input.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #440: the right-click menu as the editing layer keeps it, read from the old one on 2026-12-05:
// where the board's right press and ⌘⇧Enter open it, what a press does while it is open, and when
// it offers arranging. The native check context-menu holds the menu itself to the old readings.
const geo = (name, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props } })
const shapes = [geo('a', 100, 100), geo('b', 400, 100), geo('c', 250, 400)]
let time = 0
const input = (f, value) => f.interaction.dispatch({ time: time += 16, ...value })
const press = (f, x, y, extra = {}) => {
  const button = extra.button ?? 0, held = { pointerId: 1, pointerType: 'mouse', button, ...extra }
  input(f, { type: 'pointer_down', point: { x, y }, buttons: button === 2 ? 2 : 1, ...held })
  return input(f, { type: 'pointer_up', point: { x, y }, buttons: 0, ...held })
}
// A right press and the window's request for the menu after it, as the host sends them.
const rightClick = (f, x, y) => { press(f, x, y, { button: 2 }); return input(f, { type: 'context_menu', point: { x, y } }) }
const enterKeys = f => input(f, { type: 'key_down', key: 'Enter', code: 'Enter', metaKey: true, shiftKey: true })
const menu = f => f.interaction.getContextMenu()

test('右键：先选中按到的，再在按的地方打开菜单；界面关上它', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    assert.equal(menu(f), null)
    assert.equal(rightClick(f, 150, 150), true, '这一下归画板，窗口不出自己的菜单')
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:a'])
    assert.deepEqual([menu(f).point, menu(f).keys], [{ x: 150, y: 150 }, false])
    f.interaction.closeContextMenu()
    assert.equal(menu(f), null)
    rightClick(f, 900, 700)
    assert.deepEqual([f.interaction.state.get().selectedIds, menu(f).point], [[], { x: 900, y: 700 }], '空处：什么都不选，菜单照开')
  } finally { f.close() }
})

test('拿着别的工具时右键不开菜单（旧版只出一个空的、看不见的）', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('draw')
    assert.equal(input(f, { type: 'context_menu', point: { x: 150, y: 150 } }), true)
    assert.equal(menu(f), null)
  } finally { f.close() }
})

test('⌘⇧Enter：在所选的正中打开（随视图换算到屏幕上），从第一行开始；没选中时不开、这个键不归画板', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    assert.equal(enterKeys(f), false)
    assert.equal(menu(f), null)
    f.interaction.setCamera({ x: 10, y: 20, z: 2 })
    press(f, (150 + 10) * 2, (150 + 20) * 2)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:a'])
    assert.equal(enterKeys(f), true)
    assert.deepEqual(menu(f).point, { x: (180 + 10) * 2, y: (155 + 20) * 2 })
    assert.equal(menu(f).keys, true)
    f.interaction.closeContextMenu()
    input(f, { type: 'key_down', key: 'Enter', code: 'Enter', metaKey: true })
    assert.equal(menu(f), null, '⌘Enter 不是它')
  } finally { f.close() }
})

test('选中图片时 ⌘⇧Enter 打开菜单、不进裁剪；Enter 和 ⇧Enter 照旧进裁剪（旧版 2026-12-05）', async () => {
  const image = { type: 'create_shape', id: 'shape:image', shapeType: 'image', x: 700, y: 300, props: { w: 160, h: 110 } }
  const f = await creationFixture({ commands: [image] })
  try {
    press(f, 780, 355)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:image'])
    assert.equal(enterKeys(f), true)
    assert.deepEqual([Boolean(menu(f)), f.interaction.state.get().croppingId ?? null], [true, null])
    f.interaction.closeContextMenu()
    await input(f, { type: 'key_down', key: 'Enter', code: 'Enter', shiftKey: true })
    assert.deepEqual([menu(f), f.interaction.state.get().croppingId], [null, 'shape:image'])
  } finally { f.close() }
})

test('画板拿着键时 Esc 只关菜单、选中的照旧，再按 Esc 才取消选中（旧版菜单里的 Esc 也只关菜单）', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    rightClick(f, 150, 150)
    assert.equal(input(f, { type: 'key_down', key: 'Escape', code: 'Escape' }), true)
    input(f, { type: 'key_up', key: 'Escape', code: 'Escape' })
    assert.deepEqual([menu(f), f.interaction.state.get().selectedIds], [null, ['shape:a']])
    input(f, { type: 'key_down', key: 'Escape', code: 'Escape' })
    assert.deepEqual(f.interaction.state.get().selectedIds, [])
  } finally { f.close() }
})

test('开着菜单时在画板上按一下只关菜单，不选也不拖；右键照常选中按到的，再在那里打开', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    rightClick(f, 900, 700)
    press(f, 150, 150)
    assert.deepEqual([menu(f), f.interaction.state.get().selectedIds], [null, []], '左键只关菜单')
    press(f, 150, 150)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:a'], '菜单关了以后照常选中')
    rightClick(f, 900, 700)
    rightClick(f, 450, 150)
    assert.deepEqual([f.interaction.state.get().selectedIds, menu(f).point], [['shape:b'], { x: 450, y: 150 }])
  } finally { f.close() }
})

test('「排列」：两个以上能对齐的，或单独一个箭头、直线、画笔线、图片、组；单独一个矩形、便签、文字、画框没有', async () => {
  const line = { type: 'create_shape', id: 'shape:line', shapeType: 'line', x: 700, y: 300,
    props: { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 200, y: 0 } } } }
  const f = await creationFixture({ commands: [...shapes, line, { type: 'create_shape', id: 'shape:note', shapeType: 'note', x: 700, y: 500 }] })
  try {
    const arrange = (x, y, extra) => { rightClick(f, x, y, extra); const value = menu(f).arrange; f.interaction.closeContextMenu(); return value }
    assert.equal(arrange(150, 150), false, '一个矩形')
    assert.equal(arrange(800, 300), true, '一条直线')
    assert.equal(arrange(780, 580), false, '一张便签')
    press(f, 150, 150); press(f, 450, 150, { shiftKey: true })
    assert.equal(arrange(150, 150), true, '两个')
    await f.interaction.runAction('group')
    assert.equal(arrange(150, 150), true, '一个组')
  } finally { f.close() }
})

test('画框适配内容：只给框里有东西的画框（旧版菜单空框没有这一行）', async () => {
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 600, y: 100, props: { w: 300, h: 200 } }
  const inner = { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:frame', x: 120, y: 80, props: { w: 60, h: 40 } }
  const empty = await creationFixture({ commands: [frame] })
  try {
    press(empty, 601, 150)
    assert.deepEqual(empty.interaction.state.get().selectedIds, ['shape:frame'])
    assert.equal(empty.interaction.canRunAction('fit-frame'), false)
    assert.equal(empty.interaction.canRunAction('remove-frame'), true)
  } finally { empty.close() }
  const full = await creationFixture({ commands: [frame, inner] })
  try {
    press(full, 601, 150)
    assert.equal(full.interaction.canRunAction('fit-frame'), true)
  } finally { full.close() }
})

test('宿主：窗口要菜单时交给画板，不出浏览器自己的菜单；在正在编辑的字、视频、嵌入上不管', async () => {
  const f = await creationFixture({ commands: shapes })
  const keys = new EventTarget(), host = new EventTarget(), errors = []
  host.ownerDocument = { defaultView: keys }; host.clientWidth = 1280; host.clientHeight = 800
  const controls = attachCanvasInput(host, f.interaction, { onError: error => errors.push(error.message), mac: false })
  const ask = (x, y) => {
    const event = Object.assign(new Event('contextmenu', { cancelable: true }), { clientX: x, clientY: y })
    host.dispatchEvent(event)
    return event.defaultPrevented
  }
  try {
    assert.equal(ask(900, 700), true)
    assert.deepEqual(f.interaction.getContextMenu().point, { x: 900, y: 700 })
    f.interaction.closeContextMenu()
    host.closest = selector => selector === '[data-canvas-input-owner]' ? {} : null
    assert.equal(ask(150, 150), false, '字上留给它自己')
    assert.equal(f.interaction.getContextMenu(), null)
    assert.deepEqual(errors, [])
  } finally { controls.dispose(); f.close() }
})
