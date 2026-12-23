import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { keysLast, watchPresses } from '../ui/kit/presses.js'

// #763: WebKit rings what a window focuses as it opens, though the mouse opened it. The page
// remembers which it had last, a press or a key, and after a press draws no ring (kit.css).
function page() {
  const document = new EventTarget(), marks = new Set()
  document.documentElement = {
    setAttribute: name => marks.add(name), removeAttribute: name => marks.delete(name), hasAttribute: name => marks.has(name),
  }
  const key = (name, held = {}) => document.dispatchEvent(Object.assign(new Event('keydown'), { key: name, ...held }))
  return { document, key, press: () => document.dispatchEvent(new Event('pointerdown')), pressed: () => marks.has('data-hc-pressed') }
}

test('鼠标按过以后记着“刚用的是鼠标”，按键以后就不记了', () => {
  const { document, key, press, pressed } = page()
  watchPresses(document)
  assert.equal(pressed(), false, '还没按过鼠标：键盘打开的照样有圈')
  for (const name of ['Enter', 'Tab', 'ArrowDown', 'a', 'Escape', ' ']) {
    press(); assert.equal(pressed(), true)
    key(name); assert.equal(pressed(), false, name)
  }
})

test('单按修饰键和带 ⌘、⌃、⌥ 的组合不算改用键盘，⌘回车算', () => {
  const { document, key, press, pressed } = page()
  watchPresses(document)
  press()
  for (const name of ['Shift', 'Meta', 'Control', 'Alt', 'CapsLock']) key(name)
  key('c', { metaKey: true }); key('a', { ctrlKey: true }); key('g', { altKey: true })
  assert.equal(pressed(), true)
  key('Enter', { metaKey: true })
  assert.equal(pressed(), false)
})

test('名字提示认不认“键盘在走”：按过键就认，按过鼠标以后、下一次按键以前不认', () => {
  const { document, key, press } = page()
  watchPresses(document)
  assert.equal(keysLast(document), true)
  press()
  assert.equal(keysLast(document), false, '鼠标点开面板时把焦点放到第一个按钮上，不该冒提示')
  key('ArrowRight')
  assert.equal(keysLast(document), true, '方向键沿着面板走，提示要跟着出来（#776）')
})

test('不再看以后就不记了', () => {
  const { document, press, pressed } = page()
  watchPresses(document)()
  press()
  assert.equal(pressed(), false)
})

test('记着鼠标时整页不画焦点圈，界面根外面的窗口也一样，文字框除外', () => {
  const style = readFileSync(new URL('../ui/kit/kit.css', import.meta.url), 'utf8')
  assert.match(style, /:root\[data-hc-pressed\] :focus-visible:not\(input, textarea, \[contenteditable="true"\]\) \{\s*outline: none;\s*\}/)
})

// The real shell check holds what is drawn (shell-arrows.mjs): only the system's WebKit refuses :focus-visible there.
test('按钮点开的菜单和小面板里，按键挪到哪一项就圈哪一项，不靠 :focus-visible（#816）', () => {
  const style = readFileSync(new URL('../ui/kit/kit.css', import.meta.url), 'utf8')
  assert.match(style, /\n\.ui-focus-rings \.ui-menu :is\(\.ui-tool, \.ui-button, \.ui-menu-item\):focus:not\(:hover\)::after,/)
  assert.match(style, /\n\.ui-focus-rings \.ui-menu-item:focus::before \{/)
})
