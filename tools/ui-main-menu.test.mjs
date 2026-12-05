import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { MainMenu, mainMenuState } from '../ui/main-menu.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #457: which rows the old main menu showed and greyed on 2026-12-05, read with nothing, one, two
// and a group chosen, with a locked object and on an empty board; the native check holds the new one
// to the old readings, keys, places and focus included, and presses its rows.
const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110 } })
const shapes = [geo('a', 100, 100), geo('b', 400, 100), geo('c', 250, 400)]
const nothing = () => {}
// Stand-ins for the host's ports: the menu reads only whether each can be used, nothing is run;
// the output's 透明 switch is kept here.
const outputPort = (on = { background: true }) => ({
  run: () => ({ status: 'complete' }), availability: () => null, background: () => on.background, setBackground: value => { on.background = value },
})
const ports = {
  clipboard: { read: async () => ({}), write: async () => {} },
  flatten: { format: 'png', preflight: () => ({ status: 'ok' }), render: async () => ({}), begin: () => ({}) },
}
const fixture = (commands = shapes, output = outputPort()) => creationFixture({ commands, ...ports, output })
// What changes between the scenes: which rows are lit, and which of the chosen objects' rows show.
const read = f => mainMenuState(f.interaction).filter(name => !['zoom-in', 'zoom-out', 'fit-all', 'content'].includes(name))

test('主菜单按钮：名字「菜单」写在按钮自己的 title 上，打开的是菜单', async () => {
  const f = await fixture()
  try {
    const markup = renderToStaticMarkup(h(UiRoot, null, h(MainMenu, { interaction: f.interaction, navigate: nothing, onError: nothing })))
    const [tag] = markup.match(/<button[^>]*data-testid="main-menu.button"[^>]*>/)
    assert.match(tag, /aria-label="菜单"/)
    assert.match(tag, /title="菜单"/)
    assert.match(tag, /aria-haspopup="menu"/)
    assert.match(tag, /aria-expanded="false"/)
  } finally { f.close() }
})

test('没选中：撤销重做、剪切复制删除、适合所选变灰，没有复制副本和选中才有的几行；100% 时恢复 100% 变灰', async () => {
  const f = await fixture()
  try {
    assert.deepEqual(read(f), [])
    assert.ok(mainMenuState(f.interaction).includes('content'), '画板上有东西：复制为、导出为在，全部解锁、选中全部亮')
  } finally { f.close() }
})

test('空画板：复制为、导出为不在，全部解锁、选中全部变灰', async () => {
  const f = await fixture([])
  try {
    assert.ok(!mainMenuState(f.interaction).includes('content'))
  } finally { f.close() }
})

test('选一个：剪切复制、复制副本、删除、锁定亮，有编辑链接和扁平化成图片；只是选中撤销不亮（ADR 0019）', async () => {
  const f = await fixture()
  try {
    await f.click(150, 150)
    assert.deepEqual(read(f), ['cut', 'copy', 'duplicate', 'delete', 'toggle-lock', 'fit-selection', 'chosen', 'flatten', 'pair:edit-link'])
  } finally { f.close() }
})

test('选两个：编辑链接换成组合；选一个组：换成解组，「解组」那一行跑的动作把组拆开', async () => {
  const f = await fixture()
  try {
    await f.click(150, 150)
    await f.click(450, 150, { shiftKey: true })
    const two = read(f)
    assert.ok(two.includes('pair:group') && two.includes('group'), two.join())
    await f.interaction.runAction('group')
    const group = read(f)
    assert.ok(group.includes('pair:ungroup') && group.includes('group') && group.includes('undo') && group.includes('flatten'), group.join())
    // The row runs what ⌘G does on a single group (main-menu.js, pairRows.ungroup).
    await f.interaction.runAction('group')
    assert.ok(read(f).includes('pair:group'), '拆开以后选着原来的两个')
  } finally { f.close() }
})

test('锁定后什么都不选，选中才有的几行都不在；全部解锁照旧亮', async () => {
  const f = await fixture()
  try {
    await f.click(150, 150)
    await f.interaction.runAction('toggle-lock')
    const locked = mainMenuState(f.interaction)
    assert.ok(!locked.includes('chosen') && !locked.includes('toggle-lock'), locked.join())
    assert.ok(locked.includes('undo') && locked.includes('content'))
  } finally { f.close() }
})

test('「透明」经编辑层读、改输出端口的开关；没有开关的端口读作 null、改不了', async () => {
  const on = { background: true }, f = await fixture(shapes, outputPort(on))
  try {
    assert.equal(f.interaction.getOutputBackground(), true)
    f.interaction.setOutputBackground(false)
    assert.equal(on.background, false)
    assert.equal(f.interaction.getOutputBackground(), false)
  } finally { f.close() }
  const bare = await fixture(shapes, { run: () => ({ status: 'complete' }), availability: () => null })
  try {
    assert.equal(bare.interaction.getOutputBackground(), null)
    assert.throws(() => bare.interaction.setOutputBackground(false), /没有背景开关/)
  } finally { bare.close() }
})
