import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CanvasUi } from '../ui/index.js'
import { uiText } from '../ui/text.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { noChinese } from './ui-english-render.mjs'

// #458: 偏好 and 专注模式. The native check preferences holds the menu, each row pressed, what is
// remembered and the button 专注模式 leaves to the old interface's readings; here what the
// interface draws for the editing layer's preferences.
const nothing = () => {}
const draw = f => renderToStaticMarkup(h(CanvasUi, { interaction: f.interaction, beginToolDrag: nothing, navigate: nothing, attachMinimap: nothing }))

test('专注模式：界面只剩左上角一个按钮（另有 Tab 才出现的「将焦点移至画布」），名字写在它自己的 title 上；关掉后界面回来', async () => {
  const f = await creationFixture()
  try {
    assert.match(draw(f), /data-testid="main-menu.button"/)
    assert.doesNotMatch(draw(f), /切换专注模式/)
    f.interaction.setPreferences({ focusMode: true })
    const markup = draw(f)
    const buttons = markup.match(/<button[^>]*>/g), classes = buttons.map(tag => tag.match(/class="([^"]+)"/)[1])
    assert.deepEqual(classes, ['ui-button ui-text-button ui-skip', 'ui-button ui-focus-button'], '只有它和 Tab 到了才看得见的「将焦点移至画布」（同旧版，#498）')
    const tag = buttons[1]
    assert.match(tag, /class="ui-button ui-focus-button"/)
    assert.match(tag, /aria-label="切换专注模式"/)
    assert.match(tag, /title="切换专注模式"/)
    f.interaction.setPreferences({ focusMode: false })
    assert.match(draw(f), /data-testid="main-menu.button"/)
  } finally { f.close() }
})

test('编辑层的每个偏好在界面上都有名字；旧版译错的两项用说清作用的名字', async () => {
  const f = await creationFixture()
  try {
    for (const name of Object.keys(f.interaction.getPreferences())) assert.equal(typeof uiText.preferences[name], 'string', name)
    assert.equal(uiText.preferences.wrapMode, '环绕选择')
    assert.equal(uiText.preferences.reduceMotion, '减少动画')
  } finally { f.close() }
})

test('界面语言是英文时，整套界面画出来的字和专注模式留下的按钮都是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setPreferences({ language: 'en' })
    const markup = draw(f)
    noChinese(markup)
    assert.match(markup, /data-testid="main-menu.button"[^>]*aria-label="Menu"|aria-label="Menu"[^>]*data-testid="main-menu.button"/)
    f.interaction.setPreferences({ focusMode: true })
    const focus = draw(f)
    noChinese(focus)
    assert.match(focus, /aria-label="Toggle Focus Mode"/)
    assert.match(focus, />Move Focus to Canvas</)
  } finally { f.close() }
})
