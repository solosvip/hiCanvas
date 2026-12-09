import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MinimalUi } from '../ui/minimal/index.js'
import { openingOptions } from '../src/new-editor/opening.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { noChinese } from './ui-english-render.mjs'

// #444: the minimal interface over the same editing layer as the default one (#436 A). Here what its
// one bar shows for what the editor holds; that a press reaches the editor through the same object the
// default toolbar uses is the interaction's own tests' (pressToolbarButton, undo, redo).
const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110 } })
const draw = f => renderToStaticMarkup(h(MinimalUi, { interaction: f.interaction, onError: () => {} }))
const buttons = markup => [...markup.matchAll(/<button[^>]*>/g)].map(([tag]) => ({
  id: tag.match(/data-testid="minimal\.([a-z]+)"/)[1], name: tag.match(/aria-label="([^"]*)"/)[1],
  chosen: tag.includes('aria-pressed="true"'), grey: tag.includes('disabled=""'),
}))

test('一条工具栏：选择、手形、画笔、矩形、箭头、文本、橡皮带快捷键的名字，一条分隔线，再是撤销、重做；跟画板的主题', async () => {
  const f = await creationFixture()
  try {
    const bar = draw(f)
    assert.match(bar, /^<div class="ui-root ui-minimal" data-canvas-theme="light"><div class="ui-minimal-dock"><div[^>]*role="toolbar"[^>]*aria-label="工具"/)
    assert.deepEqual(buttons(bar).map(item => [item.id, item.name]), [
      ['select', '选择 — V'], ['hand', '手形 — H'], ['draw', '画笔 — D'], ['rectangle', '矩形 — R'], ['arrow', '箭头'], ['text', '文本 — T'],
      ['eraser', '橡皮 — E'], ['undo', '撤销 — ⌘ Z'], ['redo', '重做 — ⌘ ⇧ Z'],
    ])
    assert.equal((bar.match(/role="separator"/g) ?? []).length, 1)
    assert.ok(bar.indexOf('role="separator"') > bar.indexOf('minimal.eraser') && bar.indexOf('role="separator"') < bar.indexOf('minimal.undo'))
    f.interaction.setTheme({ preference: 'dark' })
    assert.match(draw(f), /data-canvas-theme="dark"/)
  } finally { f.close() }
})

test('选着的工具亮：开始是选择；换成矩形（几何工具的矩形）亮矩形，换成椭圆形时这条上没有亮的', async () => {
  const f = await creationFixture()
  try {
    const chosen = () => buttons(draw(f)).filter(item => item.chosen).map(item => item.id)
    assert.deepEqual(chosen(), ['select'])
    await f.interaction.pressToolbarButton({ toolId: 'draw' })
    assert.deepEqual(chosen(), ['draw'])
    await f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'rectangle' })
    assert.deepEqual(chosen(), ['rectangle'])
    await f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'ellipse' })
    assert.deepEqual(chosen(), [])
    assert.deepEqual(buttons(draw(f)).filter(item => item.id === 'undo' || item.id === 'redo').map(item => item.chosen), [false, false])
  } finally { f.close() }
})

test('撤销、重做没东西可做时变灰：刚打开都灰；改过以后撤销亮，撤销后重做亮', async () => {
  const f = await creationFixture({ commands: [geo('a', 100, 100)] })
  try {
    const grey = () => buttons(draw(f)).filter(item => item.grey).map(item => item.id)
    assert.deepEqual(grey(), ['undo', 'redo'])
    await f.click(150, 150)
    await f.interaction.runAction('nudge-right')
    assert.deepEqual(grey(), ['redo'])
    await f.interaction.undo()
    assert.deepEqual(grey(), ['undo'])
  } finally { f.close() }
})

test('只有地址里写 ?ui=minimal 才用极简界面，别的都用默认界面', () => {
  assert.equal(openingOptions({ search: '?ui=minimal' }).minimalUi, true)
  assert.equal(openingOptions({ search: '?editor=new&ui=minimal' }).minimalUi, true)
  for (const search of ['', '?ui=default', '?ui=Minimal', '?editor=new']) assert.equal(openingOptions({ search }).minimalUi, false, search)
})

test('界面语言是英文时，极简界面的工具名和撤销重做都是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setPreferences({ language: 'en' })
    const bar = draw(f)
    noChinese(bar)
    assert.match(bar, /role="toolbar"[^>]*aria-label="Tools"/)
    assert.deepEqual(buttons(bar).map(item => item.name), [
      'Select — V', 'Hand — H', 'Draw — D', 'Rectangle — R', 'Arrow', 'Text — T', 'Eraser — E', 'Undo — ⌘ Z', 'Redo — ⌘ ⇧ Z',
    ])
  } finally { f.close() }
})
