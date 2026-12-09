import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EDGE, openingPlace, placeInside } from '../src/image-models/dialogPlace.js'

// The settings dialog (生图模型 and AI 接入) stays wholly inside the window, so 保存模型 under a tall
// form can always be reached (#576).
const tall = { width: 1440, height: 1100 }, short = { width: 1440, height: 868 }, form = { width: 624, height: 763 }

test('设置对话框按自己的大小在窗口正中打开，落在整像素上（#576、#607）', () => {
  const place = openingPlace(tall, form)
  assert.deepEqual(place, { x: 408, y: 169 })
  assert.deepEqual(openingPlace({ width: 1441, height: 901 }, { width: 680, height: 600 }), { x: 381, y: 151 }, '奇数差取整，字不发虚')
  assert.equal(placeInside(place, form, tall), place, '放得下就不动，还是同一个位置')
})

test('对话框长高到窗口下沿外面时往上挪，下面留出同样的边（#576）', () => {
  const place = placeInside(openingPlace(short, { width: 624, height: 560 }), form, short)
  assert.deepEqual(place, { x: 408, y: short.height - form.height - EDGE })
  assert.ok(place.y + form.height <= short.height - EDGE, '保存模型所在的下沿在窗口里')
})

test('对话框比窗口还高时贴着上边，左右照样留边；拖出窗口也拉回来（#576）', () => {
  assert.deepEqual(placeInside({ x: 408, y: 300 }, { width: 624, height: 2000 }, short), { x: 408, y: EDGE })
  assert.deepEqual(placeInside({ x: -300, y: 9000 }, form, short), { x: EDGE, y: short.height - form.height - EDGE })
  assert.deepEqual(placeInside({ x: 9000, y: -50 }, form, { width: 600, height: 868 }), { x: EDGE, y: EDGE }, '窗口比对话框还窄时贴左边')
})

test('样式表让对话框不比窗口高、多出来的在里面滚动，上下留的边和挪位置用的一样（#576）', () => {
  const css = readFileSync(new URL('../src/styles/models.css', import.meta.url), 'utf8')
  const rule = css.match(/\.hc-model-dialog \{([^}]*)\}/)?.[1] ?? ''
  assert.match(rule, /max-height: calc\(100dvh - var\(--spacing-lg\) \* 2\);/)
  assert.match(rule, /overflow: auto;/)
  const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
  assert.equal(Number(tokens.match(/--spacing-lg: (\d+)px;/)?.[1]), EDGE)
})

test('设置面板高度固定：切换分类、内容多少都不变，窗口不够高时取窗口高减两边，放不下的在右边内容区里滚动（#607）', () => {
  const css = readFileSync(new URL('../src/styles/settings.css', import.meta.url), 'utf8')
  const rule = selector => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''
  const dialog = rule('.hc-model-dialog.hc-settings-dialog')
  assert.match(dialog, /\n {2}height: min\(var\(--spacing-settings-height\), 100dvh - var\(--spacing-lg\) \* 2\);/, '定的是高度，不是随内容长的最高高度')
  assert.match(dialog, /overflow: hidden;/, '面板自己不滚')
  assert.match(dialog, /grid-template-rows: minmax\(var\(--spacing-none\), 1fr\);/, '那一行不被内容撑高，内容区才滚得起来')
  assert.match(rule('.hc-settings-main'), /grid-template-rows: auto minmax\(var\(--spacing-none\), 1fr\);/, '标题行在上，内容区占满剩下的')
  assert.match(rule('.hc-settings-body'), /overflow: auto;/, '内容区自己滚')
  const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
  assert.equal(Number(tokens.match(/--spacing-settings-height: (\d+)px;/)?.[1]), 600)
})
