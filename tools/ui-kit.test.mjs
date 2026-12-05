import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Hand } from 'lucide-react'
import { formatShortcut, Icon, IconButton, Kbd, shortcutKeys, ToolButton, UiRoot } from '../ui/kit/index.js'

test('快捷键照旧版的写法：修饰键在前，一键一格', () => {
  assert.equal(formatShortcut({ keys: ['h'], mod: true, shift: true }), '⌘\u2009⇧\u2009H')
  assert.equal(formatShortcut({ keys: [']'], alt: true }), '⌥\u2009]')
  assert.equal(formatShortcut({ keys: ['0'], shift: true }), '⇧\u20090')
  assert.deepEqual(shortcutKeys({ keys: ['Delete'] }), ['⌫'])
  assert.deepEqual(shortcutKeys({ keys: ['Enter'], mod: true, shift: true }), ['⌘', '⇧', 'Enter'])
  assert.deepEqual(shortcutKeys({ keys: ['ArrowUp', 'ArrowDown'], mod: true }), ['⌘', '↑', '↓'])
  assert.equal(formatShortcut(null), '')
  assert.equal(renderToStaticMarkup(h(Kbd, { shortcut: { keys: ['i'], mod: true } })), '<kbd class="ui-kbd"><span>⌘</span><span>I</span></kbd>')
  assert.equal(renderToStaticMarkup(h(Kbd, { shortcut: null })), '')
})

test('工具按钮的名字带快捷键，选中时标出来；不能用的按钮不显示提示', () => {
  const tool = renderToStaticMarkup(h(UiRoot, { theme: 'dark' }, h(ToolButton, { icon: Hand, label: '手形', shortcut: { keys: ['h'] }, selected: true })))
  assert.match(tool, /^<div class="ui-root" data-canvas-theme="dark">/)
  assert.match(tool, /<button[^>]*class="ui-tool"[^>]*aria-label="手形 — H"[^>]*aria-pressed="true"[^>]*data-selected="true"/)
  assert.match(tool, /<svg[^>]*class="[^"]*\bui-icon"[^>]*aria-hidden="true"/)
  const idle = renderToStaticMarkup(h(UiRoot, null, h(ToolButton, { icon: Hand, label: '手形' })))
  assert.match(idle, /aria-label="手形"[^>]*aria-pressed="false"/)
  assert.doesNotMatch(idle, /data-selected/)
  const off = renderToStaticMarkup(h(UiRoot, null, h(IconButton, { icon: Hand, label: '撤销', shortcut: { keys: ['z'], mod: true }, disabled: true })))
  assert.match(off, /class="ui-button"[^>]*aria-label="撤销 — ⌘ Z"|aria-label="撤销 — ⌘ Z"[^>]*class="ui-button"/)
  assert.match(off, /disabled=""/)
})

test('带字的工具按钮把名字放进按钮自己的 title，字跟在图标后；不是可选工具的按钮不带按下状态；自画图标照 Lucide 的框画', () => {
  const labelled = renderToStaticMarkup(h(UiRoot, null, h(ToolButton, { icon: Hand, label: '标注', tooltip: false }, '标注')))
  assert.match(labelled, /<button[^>]*class="ui-tool ui-tool-labelled"[^>]*aria-label="标注"[^>]*title="标注"/)
  assert.match(labelled, /<\/svg><span class="ui-tool-label">标注<\/span><\/button>/)
  const more = renderToStaticMarkup(h(UiRoot, null, h(ToolButton, { icon: Hand, label: '更多', selected: null })))
  assert.doesNotMatch(more, /aria-pressed|title=/)
  const drawn = renderToStaticMarkup(h(Icon, { icon: [['path', { d: 'M7 5h14l-4 14H3z' }], ['circle', { cx: '15', cy: '9', r: '1.5' }]] }))
  assert.match(drawn, /^<svg[^>]*viewBox="0 0 24 24"[^>]*stroke-width="2"[^>]*stroke-linecap="round"[^>]*class="ui-icon"[^>]*aria-hidden="true"/)
  assert.match(drawn, /<path d="M7 5h14l-4 14H3z"><\/path><circle cx="15" cy="9" r="1.5"><\/circle><\/svg>$/)
})
