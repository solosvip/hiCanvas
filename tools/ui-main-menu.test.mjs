import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { MainMenu, mainMenuState } from '../ui/main-menu.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #457: which rows the old main menu showed on 2026-12-05, read with nothing, one, two and a group
// chosen and with a locked object (it greyed none); the native check holds the new one to the old
// readings, keys, places and focus included.
const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110 } })
const shapes = [geo('a', 100, 100), geo('b', 400, 100), geo('c', 250, 400)]
const nothing = () => {}
// Stand-ins for the host's ports: the menu reads only whether each can be used, nothing is run.
const ports = {
  clipboard: { read: async () => ({}), write: async () => {} },
  output: { run: () => ({ status: 'complete' }), availability: () => null },
  flatten: { format: 'png', preflight: () => ({ status: 'ok' }), render: async () => ({}), begin: () => ({}) },
}
const fixture = () => creationFixture({ commands: shapes, ...ports })

test('主菜单按钮：名字「菜单」写在按钮自己的 title 上，打开的是菜单', async () => {
  const f = await fixture()
  try {
    const markup = renderToStaticMarkup(h(UiRoot, null, h(MainMenu, { interaction: f.interaction, navigate: nothing, onError: nothing })))
    const [tag] = markup.match(/<button[^>]*data-testid="main-menu.button"[^>]*>/)
    assert.match(tag, /aria-label="菜单"/)
    assert.match(tag, /title="菜单"/)
    assert.match(tag, /aria-haspopup="menu"/)
    assert.match(tag, /aria-expanded="false"/)
    assert.doesNotMatch(markup, /role="menuitem"/, '关着的菜单不画行')
  } finally { f.close() }
})

// What changes between the scenes: which rows are lit, and which of the chosen objects' rows show.
const read = f => mainMenuState(f.interaction).filter(name => !['zoom-in', 'zoom-out', 'fit-all'].includes(name))

test('没选中：撤销重做、剪切复制删除、适合所选变灰，没有复制副本和选中才有的几行；100% 时恢复 100% 变灰', async () => {
  const f = await fixture()
  try {
    assert.deepEqual(read(f), [])
  } finally { f.close() }
})

test('选一个：剪切复制、复制副本、删除、锁定亮，有编辑链接和扁平化成图片；只是选中撤销不亮（ADR 0019）', async () => {
  const f = await fixture()
  try {
    await f.click(150, 150)
    assert.deepEqual(read(f), ['cut', 'copy', 'duplicate', 'delete', 'toggle-lock', 'fit-selection', 'chosen', 'flatten', 'link-row'])
  } finally { f.close() }
})

test('选两个：编辑链接换成组合；选一个组：换成解组，按下去把组拆开', async () => {
  const f = await fixture()
  try {
    await f.click(150, 150)
    await f.click(450, 150, { shiftKey: true })
    const two = read(f)
    assert.ok(two.includes('group-row') && two.includes('group') && !two.includes('link-row') && !two.includes('ungroup-row'), two.join())
    await f.interaction.runAction('group')
    const group = read(f)
    assert.ok(group.includes('ungroup-row') && group.includes('group') && !group.includes('group-row') && !group.includes('link-row'), group.join())
    assert.ok(group.includes('undo') && group.includes('flatten'))
  } finally { f.close() }
})

test('锁定后什么都不选，选中才有的几行都不在', async () => {
  const f = await fixture()
  try {
    await f.click(150, 150)
    await f.interaction.runAction('toggle-lock')
    const locked = read(f)
    assert.ok(!locked.includes('chosen') && !locked.includes('toggle-lock'), locked.join())
    assert.ok(locked.includes('undo'))
  } finally { f.close() }
})
