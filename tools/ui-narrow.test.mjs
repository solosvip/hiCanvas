import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { colorPaint } from '../renderer/geometry.js'
import { UiRoot } from '../ui/kit/index.js'
import { narrowLayout } from '../ui/canvas-ui.js'
import { QuickActions } from '../ui/quick-actions.js'
import { StyleButton, shownColor } from '../ui/style-button.js'
import { Toolbar } from '../ui/toolbar.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #451: the interface in a narrow window, as the old one was read on 2026-12-05 across widths; the
// native checks hold the drawn parts to the old one's readings.
const draw = node => renderToStaticMarkup(h(UiRoot, null, node))

test('窗口窄到 840 及以下，快捷按钮挪进工具栏上方的标签；640 及以下样式面板改从工具栏旁的按钮打开', () => {
  for (const [width, tab, card] of [[0, false, false], [1440, false, false], [841, false, false], [840, true, false], [641, true, false],
    [640, true, true], [360, true, true]]) {
    assert.deepEqual(narrowLayout(width), { tab, card }, `${width}`)
  }
})

test('样式按钮显示的颜色：选择工具下选着的都一样就是它，不一样是 mixed；没选东西、选的没有颜色或拿着别的工具，用下一个形状的颜色', () => {
  const styles = (color, next = 'black') => ({ styles: { color }, next: { color: next } })
  assert.equal(shownColor(styles({ state: 'shared', value: 'red' }), 'select'), 'red')
  assert.equal(shownColor(styles({ state: 'mixed' }), 'select'), 'mixed')
  assert.equal(shownColor(styles({ state: 'unsupported' }, 'blue'), 'select'), 'blue')
  assert.equal(shownColor(styles(undefined, 'green'), 'select'), 'green')
  assert.equal(shownColor(styles({ state: 'shared', value: 'red' }, 'blue'), 'draw'), 'blue', '拿着画笔时是画笔的颜色，同旧版（#435）')
  assert.equal(shownColor(styles({ state: 'mixed' }, 'blue'), 'draw'), 'blue')
})

test('窄窗口的工具栏：标签在工具栏前、和锁一起站在工具栏上；样式卡片跟在后面；640 及以下工具变窄', async () => {
  const f = await creationFixture({ chooseMedia: () => {} })
  try {
    const toolbar = width => draw(h(Toolbar, {
      interaction: f.interaction, beginToolDrag: () => {}, width, onError: () => {},
      tab: width <= 840 && h('i', { 'data-part': 'tab' }), aside: width <= 640 && h('i', { 'data-part': 'aside' }),
    }))
    const wide = toolbar(1440)
    assert.doesNotMatch(wide, /ui-toolbar-tab|data-part|ui-toolbar-compact/)
    assert.match(toolbar(840), /<div class="ui-toolbar-stack"><div class="ui-toolbar-tab"><i data-part="tab"><\/i><\/div><div[^>]*class="ui-toolbar"/)
    assert.doesNotMatch(toolbar(641), /ui-toolbar-compact|data-part="aside"/)
    f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'star' })
    const compact = toolbar(640)
    assert.match(compact, /<div class="ui-toolbar-stack"><button[^>]*data-testid="tool-lock"[^>]*>.*?<\/button><div class="ui-toolbar-tab">/)
    assert.match(compact, /class="ui-toolbar ui-toolbar-compact"/)
    assert.match(compact, /<\/div><\/div><i data-part="aside"><\/i><\/div><\/div><\/div>$/)
  } finally { f.close() }
})

test('标签里的快捷按钮：「操作」面板往上开，按钮底块朝上渐显', async () => {
  const f = await creationFixture({ chooseMedia: () => {} })
  try {
    const row = opens => draw(h(QuickActions, { interaction: f.interaction, opens, onError: () => {} }))
    assert.match(row(undefined), /data-opens="below" data-testid="actions-menu.button"/)
    assert.match(row('above'), /data-opens="above" data-testid="actions-menu.button"/)
  } finally { f.close() }
})

test('样式按钮：画成正在用的颜色（按主题的笔画色），是一个方块；选着的颜色不一样时换成省略号，用下一个形状的颜色；标题「样式」、没有悬停提示', async () => {
  const f = await creationFixture({ chooseMedia: () => {}, commands: [
    { type: 'create_shape', id: 'shape:a', shapeType: 'geo', props: { color: 'red' } },
    { type: 'create_shape', id: 'shape:b', shapeType: 'geo', x: 300, props: { color: 'blue' } },
  ] })
  try {
    const button = theme => draw(h(StyleButton, { interaction: f.interaction, theme, onError: () => {} }))
    const swatch = '<span class="ui-style-card-swatch"></span></button>'
    const painted = (color, theme) => new RegExp(`style="color:${colorPaint({ color }, theme).stroke}"[^>]*>${swatch}`)
    const black = button('light')
    const card = '<div class="ui-style-card"><button type="button" class="ui-tool ui-style-card-button" '
      + 'title="样式" aria-label="样式" data-testid="mobile-styles.button"'
    assert.ok(black.includes(card), black)
    assert.match(black, painted('black', 'light'))
    assert.match(button('dark'), painted('black', 'dark'))
    assert.doesNotMatch(black, /aria-describedby/)
    f.interaction.select('all')
    const mixed = button('light')
    assert.doesNotMatch(mixed, /ui-style-card-swatch/)
    assert.match(mixed, new RegExp(`style="color:${colorPaint({ color: 'black' }, 'light').stroke}"[^>]*><span class="ui-icon"`))
    await f.interaction.setStyles({ color: 'green' })
    assert.match(button('light'), painted('green', 'light'))
  } finally { f.close() }
})
