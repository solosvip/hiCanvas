import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { arrangeGroups, contextMenuState, reorderRows } from '../ui/context-menu-state.js'
import { boardRows } from '../ui/studio/board-menu.js'
import { createRows } from '../ui/studio/create-menu.js'
import { exportAction } from '../ui/studio/export-window.js'
import { emptiness, frameNames } from '../ui/studio/over-board.js'
import { showKey } from '../ui/studio/show.js'
import { canvasToolRegistry } from '../engine/index.js'
import { toolbarItems } from '../ui/toolbar-items.js'
import { uiText } from '../ui/text.js'
import { studioText } from '../ui/studio/text.js'
import { StudioUi } from '../ui/studio/index.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #949: the studio's right-click menu. Which rows it shows for what the editing layer offers, and that nothing the
// default menu offers is lost; what is pressed, and how it looks, are studio-check's.
const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110 } })
const shapes = [geo('a', 100, 100), geo('b', 400, 100), geo('c', 250, 400)]
const ports = {
  clipboard: { read: async () => ({}), write: async () => {} },
  flatten: { format: 'png', preflight: () => ({ status: 'ok' }), render: async () => ({}), begin: () => ({}) },
  output: { run: () => ({ status: 'complete' }), availability: () => null, background: () => true, setBackground: () => {} },
}
const fixture = (commands = shapes) => creationFixture({ commands, ...ports })
let time = 0
const input = (f, value) => f.interaction.dispatch({ time: time += 16, ...value })
const press = (f, x, y, extra = {}) => {
  const button = extra.button ?? 0, held = { pointerId: 1, pointerType: 'mouse', button, ...extra }
  input(f, { type: 'pointer_down', point: { x, y }, buttons: button === 2 ? 2 : 1, ...held })
  input(f, { type: 'pointer_up', point: { x, y }, buttons: 0, ...held })
}
// Right-clicked at a point: the names offered there, and the rows the studio makes of them.
function at(f, x, y) {
  press(f, x, y, { button: 2 }); input(f, { type: 'context_menu', point: { x, y } })
  const { names } = contextMenuState(f.interaction)
  f.interaction.closeContextMenu()
  return { names, rows: boardRows(names) }
}
const flat = rows => rows.flat()

test('空画板只有粘贴、放图片；空处右键（画板上有东西）多出全选、看全部、复制和导出', async () => {
  const empty = await fixture([])
  try { assert.deepEqual(at(empty, 600, 600).rows, [['paste', 'picture']]) } finally { empty.close() }
  const f = await fixture()
  try {
    assert.deepEqual(at(f, 900, 700).rows, [['paste', 'picture'], ['select-all', 'fit-all', 'copy-as-png', 'copy-as-svg', 'export']])
  } finally { f.close() }
})

test('选中一个矩形：照原型的次序，剪切那组、顺序和锁定那组、复制导出那组，删除单独在最后', async () => {
  const f = await fixture()
  try {
    assert.deepEqual(at(f, 150, 150).rows, [
      ['cut', 'copy', 'paste', 'duplicate', 'select-all'],
      ['order', 'flatten', 'link', 'lock'],
      ['copy-as-png', 'copy-as-svg', 'export'],
      ['delete'],
    ])
  } finally { f.close() }
})

test('选中两个有排列和组合，一个组换成解组', async () => {
  const f = await fixture()
  try {
    press(f, 150, 150); press(f, 450, 150, { shiftKey: true })
    assert.deepEqual(at(f, 150, 150).rows[1].slice(0, 3), ['order', 'arrange', 'group'])
    await f.interaction.runAction('group')
    const grouped = at(f, 150, 150).rows[1]
    assert.ok(grouped.includes('ungroup') && !grouped.includes('group'), grouped.join())
  } finally { f.close() }
})

test('锁着的只给复制、导出和解锁；锁着画框里的连解锁也没有', async () => {
  const lock = id => ({ type: 'update', id, changes: { isLocked: true } })
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 600, y: 300, props: { w: 300, h: 200 } }
  const inner = { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:frame', x: 120, y: 80, props: { w: 60, h: 40 } }
  const f = await fixture([...shapes, frame, inner, lock('shape:a'), lock('shape:frame')])
  try {
    assert.deepEqual(at(f, 180, 155).rows, [['copy', 'paste', 'select-all'], ['unlock'], ['copy-as-png', 'copy-as-svg', 'export']])
    assert.deepEqual(at(f, 750, 400).rows, [['copy', 'paste', 'select-all'], ['copy-as-png', 'copy-as-svg', 'export']])
  } finally { f.close() }
})

test('画框、网页卡片和图片：各自那几行都在', async () => {
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 600, y: 100, props: { w: 300, h: 200 } }
  const inner = { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:frame', x: 120, y: 80, props: { w: 60, h: 40 } }
  const embed = { type: 'create_shape', id: 'shape:embed', shapeType: 'embed', x: 100, y: 500, props: { url: 'https://youtu.be/demo', w: 300, h: 200 } }
  const asset = { type: 'put', record: { id: 'asset:p', typeName: 'asset', type: 'image', meta: {},
    props: { src: 'data:image/png;base64,AA==', name: 'p.png', w: 100, h: 100, mimeType: 'image/png', isAnimated: false } } }
  const picture = { type: 'create_shape', id: 'shape:p', shapeType: 'image', x: 900, y: 500, props: { w: 100, h: 100, assetId: 'asset:p' } }
  const f = await fixture([frame, inner, embed, asset, picture])
  try {
    const box = flat(at(f, 601, 150).rows)
    assert.ok(box.includes('fit-frame') && box.includes('remove-frame'), box.join())
    assert.ok(flat(at(f, 250, 600).rows).includes('bookmark'))
    assert.ok(flat(at(f, 950, 550).rows).includes('download'))
  } finally { f.close() }
})

test('默认菜单给的每一样，工作室菜单里都有地方按：排列和顺序在各自的子菜单里，其余各有一行', async () => {
  const under = new Map([...reorderRows.map(([, act]) => [act, 'order']), ...arrangeGroups.flat().map(([, act]) => [act, 'arrange'])])
  const rowOf = { 'toggle-lock': ['lock', 'unlock'], group: ['group', 'ungroup'], ungroup: ['ungroup'] }
  const shown = (name, rows) => (rowOf[name] ?? [under.get(name) ?? name]).some(row => rows.includes(row))
  const f = await fixture()
  try {
    press(f, 150, 150); press(f, 450, 150, { shiftKey: true }); press(f, 300, 450, { shiftKey: true })
    const { names, rows } = at(f, 150, 150)
    // What says something about the menu and is no row of its own.
    const said = new Set(['chosen', 'content', 'arrange'])
    assert.deepEqual(names.filter(name => !said.has(name) && !shown(name, flat(rows))), [])
    assert.ok(names.some(name => under.get(name) === 'arrange') && flat(rows).includes('arrange'))
  } finally { f.close() }
})

test('右键菜单关着时只画它开的那个点', async () => {
  const f = await fixture()
  try {
    const markup = renderToStaticMarkup(h(StudioUi, { interaction: f.interaction, navigate: () => {}, attachMinimap: () => {} }))
    assert.doesNotMatch(markup, /role="menu"/)
    assert.match(markup, /class="ui-context-point"/)
  } finally { f.close() }
})

test('双击小菜单：原型的次序，每一行的工具开着、有名字', () => {
  assert.deepEqual(createRows.map(([kind]) => kind), ['text', 'picture', 'ai-image', 'frame', 'note'])
  for (const [kind, , word, item] of createRows) {
    assert.ok(kind === 'picture' || Object.hasOwn(canvasToolRegistry, kind), kind)
    assert.ok(studioText.create[word], word)
    assert.ok(toolbarItems.some(entry => entry.id === item), item)
  }
  assert.equal(studioText.create.label, '在这里新建')
  assert.ok(uiText.actions.paste)
})

test('导出窗口：挑什么、什么格式就走哪个现成的导出动作，整块和选中的都能按', async () => {
  assert.deepEqual([exportAction('chosen', 'png'), exportAction('all', 'svg')], ['export-as-png', 'export-all-as-svg'])
  const f = await fixture()
  try {
    press(f, 150, 150)
    for (const what of ['all', 'chosen']) for (const format of ['png', 'svg']) {
      assert.ok(f.interaction.canRunAction(exportAction(what, format)), `${what} ${format}`)
    }
  } finally { f.close() }
})

test('空板说从哪开始，东西都拖出视野说回到内容；拿着别的工具、正在拖时不说', () => {
  const state = extra => ({ toolId: 'select', hasContent: true, contentOffscreen: false, mode: 'idle', ...extra })
  assert.equal(emptiness(state({ hasContent: false })), 'empty')
  assert.equal(emptiness(state({ contentOffscreen: true })), 'away')
  assert.equal(emptiness(state()), '')
  assert.equal(emptiness(state({ contentOffscreen: true, mode: 'panning' })), '')
  assert.equal(emptiness(state({ hasContent: false, toolId: 'draw' })), '')
})

test('画框顶边出了视野、人在框里时名字贴边：贴在框左边或窗口边，最多四个，露得太少的不贴', () => {
  const view = { camera: { x: 0, y: 0, z: 1 }, viewport: { w: 1200, h: 800 } }
  const frame = (id, x, y, w = 600, h = 500) => ({ id, name: id, box: { x, y, w, h } })
  assert.deepEqual(frameNames([frame('a', 200, -100)], view), [{ id: 'a', name: 'a', x: 200, room: 600 }])
  assert.deepEqual(frameNames([frame('left', -300, -100)], view), [{ id: 'left', name: 'left', x: 12, room: 288 }])
  assert.deepEqual(frameNames([frame('below', 200, 100), frame('gone', 200, -600), frame('sliver', 1150, -100), frame('thin', -540, -100)], view), [])
  const five = [0, 1, 2, 3, 4].map(n => frame(`f${n}`, n * 100, -100))
  assert.deepEqual(frameNames(five, view).map(one => one.id), ['f0', 'f1', 'f2', 'f3'])
  // Seen at twice the size, the frame's place is on the screen's points.
  assert.deepEqual(frameNames([frame('b', 100, -100, 200, 500)], { ...view, camera: { x: -20, y: 0, z: 2 } }),
    [{ id: 'b', name: 'b', x: 160, room: 400 }])
})

test('编辑层给得出画板上看得见的画框：锁住的算，藏起来的和框里的框不算，改了就跟着变', async () => {
  const props = id => ({ w: 300, h: 200, name: id })
  const made = (id, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'frame', x: 10, y: 20, props: props(id), ...extra })
  const set = (id, changes) => ({ type: 'update', id: `shape:${id}`, changes })
  const f = await fixture([made('a'), made('locked'), set('locked', { isLocked: true }), made('hidden'), set('hidden', { opacity: 0 }),
    made('inner', { parentId: 'shape:a' }), geo('box', 0, 0)])
  try {
    assert.deepEqual(f.interaction.getFrames().map(one => one.name).sort(), ['a', 'locked'])
    assert.deepEqual(f.interaction.getFrames().find(one => one.name === 'a').box, { x: 10, y: 20, w: 300, h: 200 })
    await f.remote([set('a', { x: 40 })])
    assert.equal(f.interaction.getFrames().find(one => one.name === 'a').box.x, 40)
  } finally { f.close() }
})

test('演示的按键：左右上下和翻页键翻一页、不出头尾，Home、End 到两头，空格回车往后（按钮上归按钮自己），Esc 退出', () => {
  assert.deepEqual(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].map(key => showKey(key, 1, 4)), [2, 2, 2, 2, 2])
  assert.deepEqual(['ArrowLeft', 'ArrowUp', 'PageUp'].map(key => showKey(key, 1, 4)), [0, 0, 0])
  assert.equal(showKey('ArrowLeft', 0, 4), 0)
  assert.equal(showKey('ArrowRight', 3, 4), 3)
  assert.equal(showKey('Home', 2, 4), 0)
  assert.equal(showKey('End', 0, 4), 3)
  assert.equal(showKey('Escape', 0, 4), 'leave')
  assert.equal(showKey(' ', 0, 4, true), null)
  assert.equal(showKey('Enter', 0, 4, true), null)
  assert.equal(showKey('a', 0, 4), null)
})
