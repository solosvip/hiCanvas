import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { CanvasContextMenu, contextMenuState } from '../ui/context-menu.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #440: which rows the old right-click menu showed on 2026-12-05, on the empty board, on a spot
// beside the shapes, on one shape of each kind, two, three and a group; the native check
// context-menu holds the new one to the old readings, places, keys and focus included, and
// presses its rows. Here: what the menu offers, read through the editing layer.
const geo = (name, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props } })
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
// Right-clicked at a point: what the menu offers there, its point and keys left out.
const offers = (f, x, y) => {
  press(f, x, y, { button: 2 }); input(f, { type: 'context_menu', point: { x, y } })
  const names = contextMenuState(f.interaction).names
  f.interaction.closeContextMenu()
  return names
}
const arranging = ['align-left', 'align-center-horizontal', 'align-right', 'align-top', 'align-center-vertical', 'align-bottom']

test('关着时什么都不读也不画，只留菜单开的那个点', async () => {
  const f = await fixture()
  try {
    assert.equal(contextMenuState(f.interaction), null)
    const markup = renderToStaticMarkup(h(UiRoot, null, h(CanvasContextMenu, { interaction: f.interaction, onError: () => {} })))
    assert.doesNotMatch(markup, /role="menu"/)
    assert.match(markup, /class="ui-context-point"/)
  } finally { f.close() }
})

test('空画板只有粘贴；画板上有东西时空处多出复制为、导出为、选中全部', async () => {
  const empty = await fixture([])
  try { assert.deepEqual(offers(empty, 600, 600), []) } finally { empty.close() }
  const f = await fixture()
  try {
    assert.deepEqual(offers(f, 900, 700), ['content'])
    assert.deepEqual(contextMenuState(f.interaction), null)
  } finally { f.close() }
})

test('一个矩形：编辑（扁平化、编辑链接、锁定）、层级、剪切复制、复制副本、删除；没有排列、没有组合', async () => {
  const f = await fixture()
  try {
    assert.deepEqual(offers(f, 150, 150).sort(), [
      'cut', 'copy', 'duplicate', 'delete', 'toggle-lock', 'flip-x', 'flip-y', 'reorder-front', 'reorder-forward', 'reorder-backward', 'reorder-back',
      'chosen', 'flatten', 'link', 'content',
    ].sort(), '翻转能做，但一个矩形不出「排列」')
  } finally { f.close() }
})

test('两个：编辑换成组合，有排列（对齐、拉伸、翻转、紧凑排布，没有分布和堆排）；三个时多出分布和堆排', async () => {
  const f = await fixture()
  try {
    press(f, 150, 150); press(f, 450, 150, { shiftKey: true })
    const two = offers(f, 150, 150)
    assert.ok(['arrange', 'group', ...arranging, 'stretch-x', 'stretch-y', 'flip-x', 'pack'].every(name => two.includes(name)), two.join())
    assert.ok(!['distribute-x', 'stack-x', 'link', 'ungroup'].some(name => two.includes(name)), two.join())
    press(f, 300, 450, { shiftKey: true })
    const three = offers(f, 150, 150)
    assert.ok(['distribute-x', 'distribute-y', 'stack-x', 'stack-y'].every(name => three.includes(name)), three.join())
  } finally { f.close() }
})

test('一个组：组合换成解组，排列只剩翻转', async () => {
  const f = await fixture()
  try {
    press(f, 150, 150); press(f, 450, 150, { shiftKey: true })
    await f.interaction.runAction('group')
    const group = offers(f, 150, 150)
    assert.ok(['arrange', 'group', 'ungroup', 'flip-x', 'flip-y', 'flatten'].every(name => group.includes(name)), group.join())
    assert.ok(!arranging.some(name => group.includes(name)), group.join())
  } finally { f.close() }
})

test('画框：框里有东西才有画框适配内容；移除画框都有；嵌入能转成书签', async () => {
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 600, y: 100, props: { w: 300, h: 200 } }
  const inner = { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:frame', x: 120, y: 80, props: { w: 60, h: 40 } }
  const embed = { type: 'create_shape', id: 'shape:embed', shapeType: 'embed', x: 100, y: 500, props: { url: 'https://youtu.be/demo', w: 300, h: 200 } }
  const f = await fixture([frame, embed])
  try {
    const bare = offers(f, 601, 150)
    assert.ok(bare.includes('remove-frame') && !bare.includes('fit-frame') && !bare.includes('link'), bare.join())
    const card = offers(f, 250, 600)
    assert.ok(card.includes('bookmark') && !card.includes('embed') && !card.includes('arrange'), card.join())
  } finally { f.close() }
  const full = await fixture([frame, inner])
  try { assert.ok(offers(full, 601, 150).includes('fit-frame')) } finally { full.close() }
})

// #482: on what is locked the old menu offers 编辑 (扁平化, 锁定/解锁), 复制, 粘贴, 复制为, 导出为 and
// 选中全部; flattening what is locked is left out on purpose. In a locked frame: no 锁定/解锁.
test('锁定的对象：只有编辑里的锁定/解锁、复制和画板上的几行；锁定画框里的连锁定/解锁也没有', async () => {
  const lock = id => ({ type: 'update', id, changes: { isLocked: true } })
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 600, y: 300, props: { w: 300, h: 200 } }
  const inner = { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:frame', x: 120, y: 80, props: { w: 60, h: 40 } }
  const f = await fixture([...shapes, frame, inner, lock('shape:a'), lock('shape:frame')])
  try {
    assert.deepEqual(offers(f, 180, 155), ['copy', 'toggle-lock', 'chosen', 'content'])
    assert.deepEqual(f.interaction.state.get().selectedIds, [], '菜单关上就不选了')
    assert.deepEqual(offers(f, 750, 400), ['copy', 'chosen', 'content'])
  } finally { f.close() }
})
