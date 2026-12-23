import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { EllipsisVertical, Hand } from 'lucide-react'
import { EllipsisVertical as lucideEllipsisVertical, Hand as lucideHand } from 'lucide'
import { iconMarkup } from '../renderer/icons.js'
import { formatShortcut, Icon, IconButton, Kbd, shortcutKeys, showsFocusRings, unmasked, ToolButton, UiRoot } from '../ui/kit/index.js'
import { broughtByKeys, hintWaits } from '../ui/kit/tooltip.js'

test('快捷键照旧版的写法：修饰键在前，一键一格，方向键连成一格（#459）', () => {
  assert.equal(formatShortcut({ keys: ['h'], mod: true, shift: true }), '⌘\u2009⇧\u2009H')
  assert.equal(formatShortcut({ keys: [']'], alt: true }), '⌥\u2009]')
  assert.equal(formatShortcut({ keys: ['0'], shift: true }), '⇧\u20090')
  assert.deepEqual(shortcutKeys({ keys: ['Delete'] }), ['⌫'])
  assert.deepEqual(shortcutKeys({ keys: ['Enter'], mod: true, shift: true }), ['⌘', '⇧', 'Enter'])
  assert.deepEqual(shortcutKeys({ keys: ['ArrowUp', 'ArrowDown'], mod: true }), ['⌘', '↑↓'])
  assert.deepEqual(shortcutKeys({ keys: [' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'] }), ['Space', '↑→↓←'], '转着圈写：上右下左')
  assert.deepEqual(shortcutKeys({ keys: ['>'], shift: true, alt: true }), ['⌥', '⇧', '﹥'], '> 和 < 写成小号的 ﹥ ﹤')
  assert.equal(formatShortcut(null), '')
  assert.equal(renderToStaticMarkup(h(Kbd, { shortcut: { keys: ['i'], mod: true } })), '<kbd class="ui-kbd"><span>⌘</span><span>I</span></kbd>')
  assert.equal(renderToStaticMarkup(h(Kbd, { shortcut: null })), '')
})

test('工具按钮的名字带快捷键，选中时标出来；不能用的按钮不显示提示', () => {
  const tool = renderToStaticMarkup(h(UiRoot, { theme: 'dark' }, h(ToolButton, { icon: Hand, label: '手形', shortcut: { keys: ['h'] }, selected: true })))
  assert.match(tool, /^<div class="ui-root" data-canvas-theme="dark">/)
  assert.match(tool, /<button[^>]*class="ui-tool"[^>]*aria-label="手形 — H"[^>]*aria-pressed="true"[^>]*data-selected="true"/)
  assert.match(tool, /<span class="ui-icon" aria-hidden="true" style="--ui-icon-mask:url\(&quot;data:image\/svg\+xml,/)
  const idle = renderToStaticMarkup(h(UiRoot, null, h(ToolButton, { icon: Hand, label: '手形' })))
  assert.match(idle, /aria-label="手形"[^>]*aria-pressed="false"/)
  assert.doesNotMatch(idle, /data-selected/)
  const off = renderToStaticMarkup(h(UiRoot, null, h(IconButton, { icon: Hand, label: '撤销', shortcut: { keys: ['z'], mod: true }, disabled: true })))
  assert.match(off, /class="ui-button"[^>]*aria-label="撤销 — ⌘ Z"|aria-label="撤销 — ⌘ Z"[^>]*class="ui-button"/)
  assert.match(off, /disabled=""/)
  const titled = renderToStaticMarkup(h(UiRoot, null, h(IconButton, { label: '本画板的图片结果', title: '图片结果', tooltip: false })))
  assert.match(titled, /aria-label="本画板的图片结果" title="图片结果"/, '自己的 title 可以比名字短（同旧版图片结果，#446）')
  const named = renderToStaticMarkup(h(UiRoot, null, h(IconButton, { label: '设置', tooltip: false })))
  assert.match(named, /aria-label="设置" title="设置"/)
})

test('带字的工具按钮把名字放进按钮自己的 title，字跟在图标后；不是可选工具的按钮不带按下状态；自画图标照 Lucide 的框画', () => {
  const labelled = renderToStaticMarkup(h(UiRoot, null, h(ToolButton, { icon: Hand, label: '标注', tooltip: false }, '标注')))
  assert.match(labelled, /<button[^>]*class="ui-tool ui-tool-labelled"[^>]*aria-label="标注"[^>]*title="标注"/)
  assert.match(labelled, /&quot;\)"><\/span><span class="ui-tool-label">标注<\/span><\/button>/)
  const more = renderToStaticMarkup(h(UiRoot, null, h(ToolButton, { icon: Hand, label: '更多', selected: null })))
  assert.doesNotMatch(more, /aria-pressed|title=/)
  const drawn = renderToStaticMarkup(h(Icon, { icon: [['path', { d: 'M7 5h14l-4 14H3z' }], ['circle', { cx: '15', cy: '9', r: '1.5' }]] }))
  const svg = mask => decodeURIComponent(mask.replaceAll('&quot;', '"').match(/url\("data:image\/svg\+xml,(.*)"\)/)[1])
  assert.match(drawn, /^<span class="ui-icon" aria-hidden="true" style="--ui-icon-mask:/)
  assert.match(svg(drawn), /^<svg[^>]*width="24" height="24" viewBox="0 0 24 24"[^>]*stroke-width="2"[^>]*stroke-linecap="round"/)
  assert.match(svg(drawn), /<path d="M7 5h14l-4 14H3z"\/><circle cx="15" cy="9" r="1.5"\/><\/svg>$/)
})

test('Lucide 的图标照旧版画成遮罩：遮罩里的形状和 lucide 数据里的一样，小号也一样', () => {
  const svg = mask => decodeURIComponent(mask.replaceAll('&quot;', '"').match(/url\("data:image\/svg\+xml,(.*)"\)/)[1])
  for (const [component, data] of [[Hand, lucideHand], [EllipsisVertical, lucideEllipsisVertical]]) {
    for (const small of [false, true]) {
      const drawn = renderToStaticMarkup(h(Icon, { icon: component, small }))
      assert.match(drawn, small ? /class="ui-icon ui-icon-small"/ : /class="ui-icon"/)
      assert.equal(svg(drawn), iconMarkup(data))
    }
  }
  assert.throws(() => renderToStaticMarkup(h(Icon, { icon: 'hand' })), /Lucide/)
  // The product's own tools are drawn as SVG themselves, as the old interface draws them.
  assert.match(renderToStaticMarkup(h(Icon, { icon: unmasked(Hand) })), /^<svg[^>]*class="lucide lucide-hand ui-icon ui-icon-unmasked" aria-hidden="true"/)
  assert.match(renderToStaticMarkup(h(Icon, { icon: unmasked([['circle', { cx: '12', cy: '12', r: '1' }]]), small: true })),
    /^<svg[^>]*stroke-linecap="round"[^>]*class="ui-icon ui-icon-small ui-icon-unmasked"[^>]*><circle cx="12" cy="12" r="1"><\/circle><\/svg>$/)
})

// #459: the native checks hold when the rings show to the old one's readings; here which keys bring them back.
test('焦点框只在用键挪焦点时出现：Tab 处处算，↑ ↓ 只在界面里算，⌘Enter（转到样式面板）算，别的键不算', () => {
  const inside = { id: 'row' }, root = { contains: target => target === inside }
  const shows = (key, target = inside) => showsFocusRings({ key, target }, root)
  assert.equal(shows('Tab'), true); assert.equal(shows('Tab', { id: 'body' }), true)
  assert.equal(shows('ArrowDown'), true); assert.equal(shows('ArrowUp'), true)
  assert.equal(shows('ArrowDown', { id: 'body' }), false, '画板上的 ↓ 是挪形状')
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'Enter', ' ', 'Escape', 'a', 'Shift', 'Meta']) assert.equal(shows(key), false, key)
  const enter = keys => showsFocusRings({ key: 'Enter', target: { id: 'body' }, ...keys }, root)
  assert.equal(enter({ metaKey: true }), true, 'I05'); assert.equal(enter({ ctrlKey: true }), true)
  assert.equal(enter({ metaKey: true, shiftKey: true }), false, '⌘⇧Enter 开右键菜单'); assert.equal(enter({ metaKey: true, altKey: true }), false)
  assert.match(renderToStaticMarkup(h(UiRoot, null, 'x')), /class="ui-root"/, '一开始没有焦点框')
})

// #490: the native toolbar check holds when hints show to the old one's readings; here the rule.
test('键盘带来的提示照指针的规矩：别的提示开着或刚关不到 300 毫秒时立刻出现，不然等一会儿', () => {
  assert.equal(hintWaits({ open: false, at: -Infinity }, 1000), true, 'Tab 到第一个按钮：等')
  assert.equal(hintWaits({ open: true, at: -Infinity }, 1000), false, '别的提示开着：立刻')
  assert.equal(hintWaits({ open: false, at: 900 }, 1000), false, '方向键挪到旁边：前一个刚关，立刻')
  assert.equal(hintWaits({ open: false, at: 700 }, 1000), true, '关了 300 毫秒以上：又要等')
})

test('提示认不认焦点只看最后一下是按键还是鼠标：系统说是键盘焦点也不算（窄窗口样式面板多要一次 Esc）', () => {
  const after = pressed => ({ documentElement: { hasAttribute: () => pressed } })
  assert.equal(broughtByKeys({ ownerDocument: after(true), matches: () => true }), false, '鼠标点开面板、代码放焦点：不冒提示')
  assert.equal(broughtByKeys({ ownerDocument: after(false), matches: () => false }), true, '按键挪过来的：冒提示（#776）')
})
