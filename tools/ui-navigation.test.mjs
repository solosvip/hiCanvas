import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { Navigation } from '../ui/navigation.js'
import { zoomPercent } from '../ui/view-rows.js'
import { BackToContent, ExitPenMode } from '../ui/helper-buttons.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #442: the rules the old navigation was read to follow on 2026-12-05; the native check
// (tools/renderer-preview/readings-check.mjs navigation) holds the new one to its readings and steps.
const shape = { type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 100, y: 100, props: { w: 160, h: 110 } }
const nothing = () => {}

test('缩放写成整数百分比：适合全部内容后的 2.4125 倍写 241%，一档档的 50%、100%、200% 照写', () => {
  assert.deepEqual([2.4125, 0.5, 1, 2, 0.999999].map(zoomPercent), ['241%', '50%', '100%', '200%', '100%'])
})

test('画出来的导航：「导航」工具条里有写着百分比的缩放和小地图按钮，名字照旧版；窗口 840 及以下只剩缩放', async () => {
  const f = await creationFixture({ commands: [shape] })
  try {
    const draw = width => renderToStaticMarkup(h(UiRoot, null,
      h(Navigation, { interaction: f.interaction, navigate: nothing, attachMinimap: nothing, width, onError: nothing })))
    const wide = draw(1440)
    assert.match(wide, /<div[^>]*role="toolbar"[^>]*aria-label="导航"/)
    assert.match(wide, /aria-label="缩放 — 100%"[^>]*data-testid="minimap.zoom-menu-button"|data-testid="minimap.zoom-menu-button"[^>]*aria-label="缩放 — 100%"/)
    assert.match(wide, /<span class="ui-button-label">100%<\/span>/)
    assert.match(wide, /aria-haspopup="menu"/, '缩放按钮打开菜单')
    assert.match(wide, /data-testid="minimap.toggle-button"/)
    assert.doesNotMatch(wide, /minimap\.zoom-in|minimap\.zoom-out/, '小地图收着时没有放大缩小按钮')
    const narrow = draw(840)
    assert.match(narrow, /minimap\.zoom-menu-button/)
    assert.doesNotMatch(narrow, /minimap\.toggle-button/, '840 宽没有小地图按钮')
    assert.match(draw(841), /minimap\.toggle-button/, '841 宽有')
    f.interaction.navigate('zoom-in'); f.frame(1000)
    assert.match(draw(1440), /缩放 — 200%/)
  } finally { f.close() }
})

// Read off the old one in the #442 review: at 580 wide the whole panel goes, and whether the
// minimap is open is kept in the page's storage under 'minimap' (true while folded away).
test('窗口 580 及以下整块导航不显示；小地图展开还是收起按旧版的键从本机存储读出', async () => {
  const f = await creationFixture({ commands: [shape] }), kept = new Map()
  globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) }
  try {
    const draw = width => renderToStaticMarkup(h(UiRoot, null,
      h(Navigation, { interaction: f.interaction, navigate: nothing, attachMinimap: nothing, width, onError: nothing })))
    assert.match(draw(581), /minimap\.zoom-menu-button/)
    assert.doesNotMatch(draw(580), /minimap\.zoom-menu-button/, '580 宽整块不显示')
    assert.doesNotMatch(draw(1440), /minimap\.zoom-in|class="ui-minimap"/, '没记过时收着')
    kept.set('minimap', 'false')
    assert.match(draw(1440), /data-testid="minimap\.zoom-in"[\s\S]*class="ui-minimap"/, '记着展开就展开')
    assert.doesNotMatch(draw(840), /class="ui-minimap"/, '窗口太窄时照样收起')
    kept.set('minimap', 'true')
    assert.doesNotMatch(draw(1440), /class="ui-minimap"/)
    kept.set('minimap', '"open"')
    assert.doesNotMatch(draw(1440), /class="ui-minimap"/, '存的不是真假值时不认')
  } finally { delete globalThis.localStorage; f.close() }
})

// A helper button drawn by itself: under the old one's test id, named by its words alone, as the old
// ones, which have no name of their own for a screen reader.
function shownHelper(markup, id, words) {
  assert.match(markup, new RegExp(`data-testid="helper-buttons.${id}"`))
  assert.match(markup, new RegExp(`<span class="ui-button-label">${words}</span>`))
  assert.doesNotMatch(markup, /<button[^>]*aria-label/, '旧版按钮没有另起读屏名字，靠字本身')
}

// Clicking it, and the view going back, is the native check's (readings-check.mjs navigation).
test('返回内容只在内容全在视野外时出现，名字就是按钮上的字', async () => {
  const f = await creationFixture({ commands: [shape] })
  try {
    const draw = () => renderToStaticMarkup(h(UiRoot, null, h(BackToContent, { interaction: f.interaction, navigate: nothing, onError: nothing })))
    assert.equal(draw().includes('helper-buttons.back-to-content'), false, '内容在视野里时不出现')
    f.interaction.setCamera({ x: -5000, y: -5000, z: 1 })
    shownHelper(draw(), 'back-to-content', '返回内容')
  } finally { f.close() }
})

// #550 (H28): pressing it, and where it sits above 返回内容, is the native check's.
test('退出手写笔模式只在用笔画过以后出现，名字就是按钮上的字；退出以后不见', async () => {
  const f = await creationFixture({ commands: [shape] })
  try {
    const draw = () => renderToStaticMarkup(h(UiRoot, null, h(ExitPenMode, { interaction: f.interaction, onError: nothing })))
    assert.equal(draw().includes('helper-buttons.exit-pen-mode'), false, '没用笔画过时不出现')
    f.key('d')
    f.pointer('down', 400, 400, { pointerType: 'pen', pressure: 0.5 })
    f.pointer('move', 440, 410, { pointerType: 'pen', pressure: 0.5 })
    await f.pointer('up', 480, 400, { pointerType: 'pen', pressure: 0 })
    shownHelper(draw(), 'exit-pen-mode', '退出手写笔模式')
    f.interaction.setPenMode(false)
    assert.equal(draw().includes('helper-buttons.exit-pen-mode'), false, '退出以后不见')
  } finally { f.close() }
})

test('界面语言是英文时，导航和左上辅助按钮的名字都是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: [shape] })
  try {
    const wide = drawInEnglish(f.interaction, h(UiRoot, null,
      h(Navigation, { interaction: f.interaction, navigate: nothing, attachMinimap: nothing, width: 1440, onError: nothing })))
    noChinese(wide)
    assert.match(wide, /role="toolbar"[^>]*aria-label="Navigation"/)
    assert.match(wide, /aria-label="Zoom — 100%"/)
    assert.match(wide, /aria-label="Toggle Minimap/)
    f.interaction.setPenMode(true)
    f.interaction.setCamera({ x: -5000, y: -5000, z: 1 })
    const helpers = drawInEnglish(f.interaction, h(UiRoot, null, h(ExitPenMode, { interaction: f.interaction, onError: nothing }),
      h(BackToContent, { interaction: f.interaction, navigate: nothing, onError: nothing })))
    noChinese(helpers)
    shownHelper(helpers, 'exit-pen-mode', 'Exit Pen Mode')
    shownHelper(helpers, 'back-to-content', 'Back to Content')
  } finally { f.close() }
})
