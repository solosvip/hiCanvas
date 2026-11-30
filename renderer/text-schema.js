import { Extension, Node } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Highlight from '@tiptap/extension-highlight'
import Code from '@tiptap/extension-code'

// Independently configured from public TipTap 3 schema / extend-extension docs.
// These blocks do not exist in the old editor. A record that has them keeps
// them, but nothing typed or pasted creates one: "> ", "```" and "---" stay text
// and pasted quotes and code blocks become paragraphs.
const retainedBlocks = {
  blockquote: { content: 'block+', group: 'block', defining: true, renderHTML: () => ['blockquote', 0] },
  codeBlock: { content: 'text*', marks: '', group: 'block', code: true, defining: true, renderHTML: () => ['pre', ['code', 0]] },
  horizontalRule: { group: 'block', renderHTML: () => ['hr'] },
}

// Legacy native keys, 2026-11-29/30. In a list Tab nests the touched items below
// the one before them and Shift+Tab lifts them out; elsewhere Tab puts one tab at
// the start of every touched block, wherever the caret is, and Shift+Tab takes one
// away. A selection of everything, or from a paragraph into a list, stays as it
// is. Tab never leaves the text. Shift+Enter is Enter.
function canvasKeys(editLink) {
  const tab = (editor, lift) => {
    const { selection, doc } = editor.state, starts = []
    let list = false
    if (!selection.$from.parent.isTextblock) return true
    doc.nodesBetween(selection.from, selection.to, (node, position) => {
      if (node.type.name === 'listItem') list = true
      if (node.isTextblock && (!lift || node.textBetween(0, node.content.size, '', ' ').startsWith('\t'))) starts.push(position + 1)
    })
    if (list) editor.commands[lift ? 'liftListItem' : 'sinkListItem']('listItem')
    else editor.commands.command(({ tr }) => { for (const start of starts.reverse()) lift ? tr.delete(start, start + 1) : tr.insertText('\t', start); return true })
    return true
  }
  return Extension.create({ name: 'canvasTextKeys', priority: 2000, addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => tab(editor, false), 'Shift-Tab': ({ editor }) => tab(editor, true),
      'Shift-Enter': ({ editor }) => editor.commands.enter(),
      'Mod-Shift-k': () => { editLink(); return true },
    }
  } })
}

export function canvasTextExtensions(content, { editLink = () => {} } = {}) {
  const attributes = new Map(), types = new Set()
  function visit(node) {
    if (!node || typeof node !== 'object') return
    types.add(node.type)
    if (node.type && node.attrs) {
      if (!attributes.has(node.type)) attributes.set(node.type, new Set())
      for (const key of Object.keys(node.attrs)) attributes.get(node.type).add(key)
    }
    node.content?.forEach(visit); node.marks?.forEach(visit)
  }
  visit(content)
  // Unknown attributes survive JSON editing but never become arbitrary DOM
  // attributes, nor are they read from pasted HTML. Known extension attributes
  // (link href, list start, etc.) keep their public extension's own behavior.
  const retained = Extension.create({
    name: 'canvasRetainedAttributes',
    addGlobalAttributes() {
      return [...attributes].map(([type, keys]) => ({ types: [type], attributes: Object.fromEntries([...keys].map(key => [key, { default: null, rendered: false, parseHTML: () => null }])) }))
    },
  })
  // Without an explicit direction the first strong character of the block decides,
  // as in the layout. The record itself is left as it was.
  const direction = Extension.create({ name: 'canvasTextDirection', addGlobalAttributes() {
    return [{ types: ['paragraph', 'heading'], attributes: { dir: { default: null,
      parseHTML: element => ['ltr', 'rtl'].includes(element.getAttribute('dir')) ? element.getAttribute('dir') : null,
      renderHTML: attrs => ({ dir: attrs.dir === 'ltr' || attrs.dir === 'rtl' ? attrs.dir : 'auto' }) } } }]
  } })
  return [
    StarterKit.configure({ code: false, blockquote: false, codeBlock: false, horizontalRule: false, trailingNode: false, link: { openOnClick: false } }),
    ...Object.entries(retainedBlocks).filter(([name]) => types.has(name)).map(([name, config]) => Node.create({ name, ...config })),
    // The old editor keeps code together with every other mark.
    Code.extend({ excludes: '' }), Highlight, retained, direction, canvasKeys(editLink),
  ]
}
