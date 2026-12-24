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
