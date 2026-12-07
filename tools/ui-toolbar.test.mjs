import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { Toolbar } from '../ui/toolbar.js'
import { UiLanguage } from '../ui/language.js'
import { hasChinese } from './check-language.mjs'
import { uiText } from '../ui/text.js'
import { uiTextEn } from '../ui/text-en.js'
import { allowedItems, toolbarItems } from '../ui/toolbar-items.js'
import { arrangeToolbar, numberedItems, toolbarFits } from '../ui/toolbar-layout.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #438: the rules the old toolbar was read to follow on 2026-12-04; the native check
// (tools/renderer-preview/toolbar-check.mjs) holds the new one to its readings.
const ids = list => list.map(item => item.id)

test('窗口多宽放几个：338 及以下 4 个，每多 330/9 宽多一个，最多 13 个（分组线算、手柄不算）', () => {
  for (const [width, count] of [[200, 4], [338, 4], [374, 4], [411, 5], [557, 9], [640, 12], [667, 12], [668, 13], [1440, 13]]) {
    assert.equal(toolbarFits(width), count, `${width}`)
  }
})

test('最后一格归更多面板：放面板里正选着的工具，没有就放上次从面板选的，再没有放面板第一个；面板总是同一列', () => {
  const rest = arrangeToolbar(toolbarItems, 1440, 'select', null)
  assert.deepEqual(ids(rest.bar), ['annotation', 'separator-ai', 'select', 'hand', 'ai-image', 'ai-draft', 'ai-film', 'ai-slides',
    'separator-draw', 'asset', 'draw', 'eraser', 'text'])
  assert.equal(rest.panel.length, 23)
  assert.deepEqual(ids(rest.panel).slice(0, 4), ['text', 'arrow', 'note', 'rectangle'])
  assert.equal(rest.bar.at(-1), rest.panel[0])
  assert.equal(arrangeToolbar(toolbarItems, 1440, 'star', null).bar.at(-1).id, 'star')
  assert.equal(arrangeToolbar(toolbarItems, 1440, 'hand', 'star').bar.at(-1).id, 'star', '换回栏上的工具，上次选的仍留在最后一格')
  assert.deepEqual(ids(arrangeToolbar(toolbarItems, 1440, 'star', null).panel), ids(rest.panel))
  const narrow = arrangeToolbar(toolbarItems, 411, 'select', 'frame')
  assert.deepEqual(ids(narrow.bar), ['annotation', 'separator-ai', 'select', 'hand', 'frame'])
  assert.equal(narrow.panel[0].id, 'ai-image')
})

test('数字键按的是栏上前十个按钮，分组线不算', () => {
  assert.deepEqual(ids(numberedItems(arrangeToolbar(toolbarItems, 1440, 'select', null).bar)),
    ['annotation', 'select', 'hand', 'ai-image', 'ai-draft', 'ai-film', 'ai-slides', 'asset', 'draw', 'eraser'])
  assert.deepEqual(ids(numberedItems(arrangeToolbar(toolbarItems, 411, 'select', null).bar)), ['annotation', 'select', 'hand', 'ai-image'])
})

test('工具栏的每个按钮编辑器都认：每个工具都选得上，每种宽度的编号按钮都登记得进去；名字都在文字表里、不重复', async () => {
  const f = await creationFixture({ chooseMedia: () => {} })
  try {
    for (const item of toolbarItems.filter(item => item.button?.toolId && !item.button.toolId.startsWith('ai-'))) {
      f.interaction.pressToolbarButton(item.button)
      assert.equal(f.interaction.state.get().toolId, item.button.toolId, item.id)
    }
    for (let width = 300; width <= 700; width += 10) {
      f.interaction.numberToolbarButtons(numberedItems(arrangeToolbar(toolbarItems, width, 'select', null).bar).map(item => item.button))
    }
    const named = toolbarItems.filter(item => !item.separator)
    for (const words of [uiText, uiTextEn]) {
      assert.ok(named.every(item => typeof words.tools[item.id] === 'string' && words.tools[item.id]), '每个按钮都有名字')
      assert.equal(new Set(named.map(item => words.tools[item.id])).size, named.length, '名字不重复')
    }
  } finally { f.close() }
})

test('产品没开放的工具不摆出来：分组线和媒体照旧，数字键只按摆出来的', async () => {
  const tools = ['select', 'hand', 'geo', 'annotation']
  assert.deepEqual(ids(allowedItems(toolbarItems, tools)).slice(0, 6), ['annotation', 'separator-ai', 'select', 'hand', 'separator-draw', 'asset'])
  assert.ok(allowedItems(toolbarItems, tools).filter(item => item.button).every(item => item.button.media || tools.includes(item.button.toolId)))
  const f = await creationFixture({ toolIds: tools, chooseMedia: () => {} })
  try {
    const shown = arrangeToolbar(allowedItems(toolbarItems, f.interaction.tools), 1440, 'select', null).bar
    f.interaction.numberToolbarButtons(numberedItems(shown).map(item => item.button))
    f.key('3'); assert.equal(f.interaction.state.get().toolId, 'hand')
    const markup = renderToStaticMarkup(h(UiRoot, null, h(Toolbar, { interaction: f.interaction, beginToolDrag: () => {}, width: 1440, onError: () => {} })))
    assert.doesNotMatch(markup, /tools\.(draw|ai-image|text)"/)
  } finally { f.close() }
})

test('画出来的工具栏：手柄、带字的标注、两条分组线、名字带快捷键、更多不带按下状态；选着会画东西的工具时出现锁定按钮', async () => {
  const f = await creationFixture({ chooseMedia: () => {} })
  try {
    const toolbar = { interaction: f.interaction, beginToolDrag: () => {}, width: 1440, onError: () => {} }
    const draw = () => renderToStaticMarkup(h(UiRoot, null, h(Toolbar, toolbar)))
    const rest = draw()
    assert.match(rest, /<div[^>]*role="toolbar"[^>]*aria-label="工具"/)
    assert.match(rest, /<button[^>]*class="ui-toolbar-grip"[^>]*title="拖动工具栏"[^>]*aria-label="拖动工具栏"/)
    assert.match(rest, /aria-label="标注"[^>]*title="标注"[^>]*>.*?<span class="ui-tool-label">标注<\/span>/)
    assert.equal(rest.match(/role="separator"/g).length, 2)
    assert.match(rest, /aria-label="选择 — V" aria-pressed="true"/)
    assert.match(rest, /aria-label="媒体 — ⌘ U" aria-pressed="false"/)
    assert.match(rest, /aria-label="AI 网页" aria-pressed="false"/)
    assert.match(rest, /data-testid="tools.more-button"[^>]*aria-label="更多"/)
    assert.doesNotMatch(rest, /data-testid="tools.more-button"[^>]*aria-pressed/)
    assert.doesNotMatch(rest, /tool-lock/)
    f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'star' })
    const star = draw()
    assert.match(star, /data-testid="tool-lock"/)
    assert.match(star, /data-testid="tools.star"[^>]*aria-label="星形" aria-pressed="true"/)
  } finally { f.close() }
})

test('界面语言是英文时，工具栏的名字、提示和快捷键都是英文，没有一个中文字；换回简体中文就是原来的字（#537）', async () => {
  const f = await creationFixture({ chooseMedia: () => {} })
  try {
    const toolbar = { interaction: f.interaction, beginToolDrag: () => {}, width: 1440, onError: () => {} }
    const draw = () => renderToStaticMarkup(h(UiLanguage, { interaction: f.interaction }, h(UiRoot, null, h(Toolbar, toolbar))))
    f.interaction.setPreferences({ language: 'en' })
    const en = draw()
    assert.equal(hasChinese(en), false)
    assert.match(en, /<div[^>]*role="toolbar"[^>]*aria-label="Tools"/)
    assert.match(en, /class="ui-toolbar-grip"[^>]*title="Move Toolbar"/)
    assert.match(en, /<span class="ui-tool-label">Annotate<\/span>/)
    assert.match(en, /aria-label="Select — V" aria-pressed="true"/)
    assert.match(en, /aria-label="Media — ⌘\u2009U"/)
    assert.match(en, /aria-label="AI Web Page"/)
    assert.match(en, /data-testid="tools.more-button"[^>]*aria-label="More"/)
    f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'star' })
    assert.match(draw(), /data-testid="tools.star"[^>]*aria-label="Star" aria-pressed="true"/)
    f.interaction.setPreferences({ language: 'zh-cn' })
    assert.match(draw(), /data-testid="tools.star"[^>]*aria-label="星形" aria-pressed="true"/)
  } finally { f.close() }
})
