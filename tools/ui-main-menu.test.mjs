import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { MainMenu } from '../ui/main-menu.js'
import { mainMenuState } from '../ui/main-menu-state.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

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
    assert.throws(() => bare.interaction.setOutputBackground(false), { detail: /no background switch/ })
  } finally { bare.close() }
})

// #549: the old main menu's 编辑 has, after 导出为 and before 扁平化 (展开), 切换自动大小 for one text of
// fixed width, 移除框架 and 适合于内容 for a frame with something in it, 转换为书签 for an embed
// (offscreen readings, 2026-12-07); this one's by the feature list's words.
test('编辑里合适的几行：固定宽度文字有自动大小，画框有移除和适配内容，嵌入能转成书签，认得出服务的书签能转成嵌入', async () => {
  const text = (id, x, autoSize) => ({ type: 'create_shape', id, shapeType: 'text', x, y: 100, text: 'Alpha Beta', props: { w: 160, autoSize } })
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 600, y: 300, props: { w: 300, h: 200 } }
  const inner = { type: 'create_shape', id: 'shape:inner', shapeType: 'geo', parentId: 'shape:frame', x: 120, y: 80, props: { w: 60, h: 40 } }
  const embed = { type: 'create_shape', id: 'shape:embed', shapeType: 'embed', x: 100, y: 600, props: { url: 'https://youtu.be/demo', w: 300, h: 200 } }
  const bookmark = (id, x, url) => ({ type: 'put', record: {
    id, typeName: 'shape', type: 'bookmark', x, y: 900, rotation: 0, index: x < 300 ? 'aY' : 'aZ', parentId: 'page:page', isLocked: false, opacity: 1,
    meta: {}, props: { w: 300, h: 320, url, assetId: null },
  } })
  const marks = [bookmark('shape:video', 100, 'https://youtu.be/demo'), bookmark('shape:page', 500, 'https://example.com/page')]
  const f = await fixture([text('shape:fixed', 100, false), text('shape:auto', 400, true), frame, inner, embed, ...marks])
  const fitting = ['auto-size', 'remove-frame', 'fit-frame', 'bookmark', 'embed']
  const shown = ids => { f.interaction.select({ ids }); return mainMenuState(f.interaction).filter(name => fitting.includes(name)).sort() }
  try {
    assert.deepEqual(shown(['shape:fixed']), ['auto-size'])
    assert.deepEqual(shown(['shape:auto']), [])
    assert.deepEqual(shown(['shape:frame']), ['fit-frame', 'remove-frame'])
    assert.deepEqual(shown(['shape:embed']), ['bookmark'])
    assert.deepEqual(shown(['shape:video']), ['embed'])
    assert.deepEqual(shown(['shape:page']), [])
  } finally { f.close() }
})

test('界面语言是英文时，主菜单按钮叫 Menu，没有一个中文字（菜单里的行由文字表对照检查管，#538）', async () => {
  const f = await fixture()
  try {
    const markup = drawInEnglish(f.interaction, h(UiRoot, null, h(MainMenu, { interaction: f.interaction, navigate: nothing, onError: nothing })))
    noChinese(markup)
    assert.match(markup, /aria-label="Menu"/)
    assert.match(markup, /title="Menu"/)
  } finally { f.close() }
})
