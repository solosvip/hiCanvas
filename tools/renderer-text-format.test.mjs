import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Editor } from '@tiptap/core'
import { canvasTextExtensions } from '../renderer/text-schema.js'
import { linkTarget, setLink, textFormats, toggleFormat } from '../renderer/text-formatting.js'
import { textLinkFromInput, normalizeTextLink } from '../model/index.js'
import { canvasShortcutFor, textFormatShortcutNames } from '../engine/index.js'
import { doc, formatCases, h, li, link, p, show, t, ul } from './renderer-preview/text-format-cases.js'

// The real editor and its key and typing handlers, without a window.
const mac = /Mac|iP(hone|[oa]d)/.test(globalThis.navigator?.platform || '')
function open(content, selection = 'end', options) {
  const editor = new Editor({ element: null, content, extensions: canvasTextExtensions(content, options), enableContentCheck: true, onContentError: ({ error }) => { throw error } })
  editor.editorState = editor.state.reconfigure({ plugins: editor.extensionManager.plugins })
  const view = { get state() { return editor.editorState }, dispatch: tr => editor.dispatchTransaction(tr), composing: false, editable: true, isDestroyed: false, endOfTextblock: () => true,
    someProp(name, run) { for (const plugin of editor.state.plugins) { const value = plugin.props[name] && run(plugin.props[name].bind(plugin)); if (value) return value } },
    updateState(state) { editor.editorState = state }, focus() {}, hasFocus: () => true }
  Object.defineProperty(editor, 'view', { value: view })
  if (selection === 'all') editor.commands.selectAll()
  else editor.commands.setTextSelection(selection === 'end' ? editor.state.doc.content.size - 1 : selection)
  if (selection === 'end') while (!editor.state.selection.$from.parent.isTextblock) editor.commands.setTextSelection(editor.state.selection.from - 1)
  return editor
}
function press(editor, keys) {
  const [key, ...held] = keys.split('+').reverse(), code = { Enter: 13, Tab: 9, Backspace: 8, Delete: 46, ArrowRight: 39 }[key] || key.charCodeAt(0)
  const has = name => held.includes(name)
  const event = { key: key.length === 1 && !has('Shift') ? key.toLowerCase() : key, keyCode: code, shiftKey: has('Shift'), altKey: has('Alt'), metaKey: has('Mod') && mac, ctrlKey: has('Mod') && !mac, preventDefault() {} }
  return Boolean(editor.view.someProp('handleKeyDown', handle => handle(editor.view, event)))
}
function type(editor, text) {
  for (const char of text) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', handle => handle(editor.view, from, to, char, () => editor.state.tr.insertText(char, from, to)))
    if (!handled) editor.view.dispatch(editor.state.tr.insertText(char, from, to))
  }
}
// Enter is dispatched as a key event by the shortcut that stands for it.
globalThis.KeyboardEvent ||= class { constructor(type, init) { Object.assign(this, { type, ...init }) } preventDefault() {} }

for (const [name, content, selection, ...steps] of formatCases) test(`编辑格式：${name}`, () => {
  const editor = open(content, selection)
  for (let i = 0; i < steps.length; i += 2) {
    if (steps[i].startsWith('type ')) type(editor, steps[i].slice(5)); else press(editor, steps[i])
    assert.equal(show(editor.getJSON()), steps[i + 1], steps.slice(0, i + 1).filter((_, n) => n % 2 === 0).join(' → '))
  }
})

const all = editor => ({ from: editor.state.selection.from, to: editor.state.selection.to })
const press1 = (editor, id) => { toggleFormat(editor, id); return show(editor.getJSON()) }

test('浮动栏五种格式切换与快捷键同一结果，选区不变', () => {
  for (const [id, reading] of [['bold', 'p("Alpha":B)'], ['italic', 'p("Alpha":I)'], ['code', 'p("Alpha":C)'], ['highlight', 'p("Alpha":H)'], ['bulletList', 'ul(li(p("Alpha")))']]) {
    const editor = open(doc(p(t('Alpha'))), 'all')
    assert.equal(press1(editor, id), reading); assert.equal(editor.isActive(id), true)
    assert.equal(editor.state.selection.empty, false)
    assert.equal(press1(editor, id), 'p("Alpha")'); assert.equal(editor.isActive(id), false)
  }
  assert.deepEqual(textFormats.map(format => format.id), ['bold', 'italic', 'code', 'link', 'bulletList', 'highlight'])
})

const A = 'https://example.invalid/a', B = 'https://example.invalid/b'
test('链接面板作用的范围：整条链接、所选文字或没有', () => {
  const content = doc(p(t('ab'), t('cd', link(A)), t('ef', link(A), 'bold'), t('gh', link(B)), t('ij')))
  // a b | c d e f | g h | i j from position 1.
  for (const [from, to, expected] of [
    [4, 4, { from: 3, to: 7, href: A }], [6, 6, { from: 3, to: 7, href: A }], [3, 3, { from: 3, to: 7, href: A }], [7, 7, { from: 3, to: 7, href: A }],
    [8, 8, { from: 7, to: 9, href: B }], [9, 9, { from: 7, to: 9, href: B }], [2, 2, null], [10, 10, null],
    [4, 6, { from: 3, to: 7, href: A }], [3, 7, { from: 3, to: 7, href: A }], [7, 9, { from: 7, to: 9, href: B }],
    [1, 3, { from: 1, to: 3, href: '' }], [9, 11, { from: 9, to: 11, href: '' }], [4, 8, { from: 4, to: 8, href: A }], [2, 5, { from: 2, to: 5, href: A }],
  ]) {
    const editor = open(content, { from, to })
    assert.deepEqual(linkTarget(editor), expected, `${from}-${to}`)
  }
})

test('设链接、改链接、删链接都不动用户的选区', () => {
  const editor = open(doc(p(t('Alpha Beta'))), { from: 1, to: 6 })
  setLink(editor, linkTarget(editor), A)
  assert.equal(show(editor.getJSON()), `p("Alpha":L(${A}) " Beta")`); assert.deepEqual(all(editor), { from: 1, to: 6 })
  editor.commands.setTextSelection({ from: 2, to: 4 })
  setLink(editor, linkTarget(editor), B)
  assert.equal(show(editor.getJSON()), `p("Alpha":L(${B}) " Beta")`); assert.deepEqual(all(editor), { from: 2, to: 4 })
  editor.commands.setTextSelection(3)
  setLink(editor, linkTarget(editor), '')
  assert.equal(show(editor.getJSON()), 'p("Alpha Beta")'); assert.deepEqual(all(editor), { from: 3, to: 3 })
})

test('全选时设链接作用于整段文字，之后仍是全选', () => {
  const editor = open(doc(p(t('Alpha')), p(t('Beta'))), 'all'), whole = editor.state.selection.toJSON()
  assert.deepEqual(whole, { type: 'all' })
  setLink(editor, linkTarget(editor), A)
  assert.equal(show(editor.getJSON()), `p("Alpha":L(${A})) p("Beta":L(${A}))`); assert.deepEqual(editor.state.selection.toJSON(), whole)
  assert.equal(linkTarget(editor).href, A)
  setLink(editor, linkTarget(editor), '')
  assert.equal(show(editor.getJSON()), 'p("Alpha") p("Beta")'); assert.deepEqual(editor.state.selection.toJSON(), whole)
})

test('Mod+Shift+K 交给链接面板，不改文字', () => {
  let opened = 0
  const editor = open(doc(p(t('Alpha'))), 'all', { editLink: () => opened++ })
  assert.equal(press(editor, 'Mod+Shift+K'), true); assert.equal(opened, 1); assert.equal(show(editor.getJSON()), 'p("Alpha")')
})

// #459: the shortcuts dialog writes the text formats' keys from the editing layer's table; each
// does in the real editor what its row says.
test('快捷键说明里文字格式的每个键，编辑文字时都管用', () => {
  const results = {
    bold: 'p("Alpha":B)', italic: 'p("Alpha":I)', code: 'p("Alpha":C)', highlight: 'p("Alpha":H)', strike: 'p("Alpha":S)',
    heading: ['h1("Alpha")', 'h6("Alpha")'], orderedList: 'ol(li(p("Alpha")))', bulletList: 'ul(li(p("Alpha")))',
  }
  for (const name of textFormatShortcutNames) {
    const { keys: [key], alt, shift } = canvasShortcutFor({ text: name }), held = ['Mod', ...alt ? ['Alt'] : [], ...shift ? ['Shift'] : []]
    for (const [n, letter] of (key === '1-6' ? ['1', '6'] : [key]).entries()) {
      let opened = 0
      const editor = open(doc(p(t('Alpha'))), 'all', { editLink: () => opened++ })
      assert.equal(press(editor, [...held, shift ? letter.toUpperCase() : letter].join('+')), true, name)
      if (name === 'link') assert.equal(opened, 1, name)
      else assert.equal(show(editor.getJSON()), [results[name]].flat()[n], name)
    }
  }
})

test('链接面板的地址：补全主机和邮箱，清空即删除，不能作链接的不接受', () => {
  for (const [value, expected] of [['example.com', 'https://example.com'], [' example.com/a?b#c ', 'https://example.com/a?b#c'], ['localhost:8080/x', 'https://localhost:8080/x'], ['中文.com', 'https://中文.com'],
    ['https://example.invalid/a', 'https://example.invalid/a'], ['HTTP://example.invalid', 'HTTP://example.invalid'], ['a@example.invalid', 'mailto:a@example.invalid'], ['mailto:a@example.invalid', 'mailto:a@example.invalid'], ['tel:+123', 'tel:+123'],
    ['', ''], ['   ', ''], ['javascript:alert(1)', null], ['data:text/html,x', null], ['file:///etc/x', null], ['ftp://example.invalid', null], ['not a url', null], ['/relative', null], ['//example.invalid', null], ['https://', null], ['https:example.invalid', null],
    ['mailto:', null], ['https://example.invalid/a b', null], ['https://user:pass@example.invalid', null], [`https://example.invalid/${'a'.repeat(9000)}`, null], [null, null]]) assert.equal(textLinkFromInput(value), expected, String(value))
})

test('点开链接只认 http(s)、邮箱和电话', () => {
  for (const [value, expected] of [['https://example.invalid/a', 'https://example.invalid/a'], ['http://example.com', 'http://example.com/'], ['mailto:a@example.invalid', 'mailto:a@example.invalid'], ['tel:123', 'tel:123'],
    ['javascript:alert(1)', null], [' java\tscript:alert(1)', null], ['data:text/html,x', null], ['file:///etc/x', null], ['ftp://example.invalid/x', null], ['/rel', null], ['example.com', null], ['https://u:p@example.invalid', null], ['https:\\\\example.invalid', null], ['https://example.invalid/a b', null], ['', null], [null, null], [undefined, null]])
    assert.equal(normalizeTextLink(value), expected, String(value))
})

test('旧版没有的块只在记录里已有时保留，输入和粘贴都造不出来', () => {
  const names = editor => Object.keys(editor.schema.nodes)
  const none = open(doc(p(t('a'))))
  for (const name of ['blockquote', 'codeBlock', 'horizontalRule']) assert.equal(names(none).includes(name), false, name)
  const kept = doc({ type: 'blockquote', content: [p(t('q'))] }, { type: 'codeBlock', attrs: { language: 'js' }, content: [t('x')] }, { type: 'horizontalRule' }, p(t('end')))
  const editor = open(kept)
  type(editor, '!')
  const json = editor.getJSON()
  assert.deepEqual(json.content.map(node => node.type), ['blockquote', 'codeBlock', 'horizontalRule', 'paragraph'])
  assert.equal(json.content[1].attrs.language, 'js')
  editor.commands.enter(); type(editor, '> x')
  assert.equal(show(editor.getJSON()).endsWith('p("> x")'), true)
})

test('进出编辑不改记录，未识别的属性原样保留且不出现在网页元素上', () => {
  const content = doc({ type: 'paragraph', attrs: { dir: 'rtl', retained: 'x' }, content: [t('a', { type: 'highlight', attrs: { color: '#ffee00', other: 1 } })] }, h(2, t('b')), ul(li(p(t('c')))))
  const editor = open(content), json = editor.getJSON()
  assert.equal(json.content[0].attrs.dir, 'rtl'); assert.equal(json.content[0].attrs.retained, 'x')
  assert.deepEqual({ ...json.content[0].content[0].marks[0].attrs }, { color: '#ffee00', other: 1 })
  const paragraph = editor.state.doc.firstChild, mark = paragraph.firstChild.marks[0]
  assert.deepEqual({ ...paragraph.type.spec.toDOM(paragraph)[1] }, { dir: 'rtl' })
  assert.deepEqual({ ...mark.type.spec.toDOM(mark)[1] }, {})
})
