import { Extension, Node, getSchema } from '@tiptap/core'
import { DOMParser, Fragment, Slice } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import Highlight from '@tiptap/extension-highlight'
import Code from '@tiptap/extension-code'
import { normalizeTextLink } from '../model/index.js'

// Independently configured from public TipTap 3 schema / extend-extension docs.
// These blocks do not exist in the old editor. A record that has them keeps
// them, but nothing typed or pasted creates one: "> ", "```" and "---" stay text
// and pasted quotes and code blocks become paragraphs.
const retainedBlocks = {
  blockquote: { content: 'block+', group: 'block', defining: true, renderHTML: () => ['blockquote', 0] },
  codeBlock: { content: 'text*', marks: '', group: 'block', code: true, defining: true, renderHTML: () => ['pre', ['code', 0]] },
  horizontalRule: { group: 'block', renderHTML: () => ['hr'] },
}

// Pasted links keep nothing but their address, and only one that may be opened;
// classes, titles and targets of other pages do not reach the record. A list
// number or kind that no browser would take is as good as none.
function cleanPasted(fragment, { link }) {
  const nodes = []
  fragment.forEach(node => {
    const mark = link.isInSet(node.marks)
    if (node.type.name === 'orderedList') {
      const { start, type } = node.attrs
      node = node.type.create({ ...node.attrs, start: Number.isSafeInteger(start) && Math.abs(start) <= 1e9 ? start : 1, type: ['1', 'a', 'A', 'i', 'I'].includes(type) ? type : null }, node.content, node.marks)
    }
    if (mark) node = node.mark(normalizeTextLink(mark.attrs.href) ? link.create({ href: mark.attrs.href }).addToSet(node.marks) : mark.removeFromSet(node.marks))
    nodes.push(node.isLeaf ? node : node.copy(cleanPasted(node.content, { link })))
  })
  return Fragment.from(nodes)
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

const canvasPaste = Extension.create({ name: 'canvasTextPaste', addProseMirrorPlugins() {
  const { marks } = this.editor.schema
  return [new Plugin({ props: { transformPasted: slice => new Slice(cleanPasted(slice.content, marks), slice.openStart, slice.openEnd) } })]
} })

// Where the model breaks a line and the browser would not by itself (text-line-hints.js): a break
// opportunity drawn there, no part of the document, so the caret, copying and undo do not see it.
const lineHints = new PluginKey('canvasLineHints')
const breakOpportunity = view => view.dom.ownerDocument.createElement('wbr')
const hintsAt = (doc, positions) => DecorationSet.create(doc, positions.map(position =>
  Decoration.widget(position, breakOpportunity, { side: -1, ignoreSelection: true, marks: doc.resolve(position).marks() })))

const canvasLineHints = Extension.create({ name: 'canvasLineHints', addProseMirrorPlugins() {
  return [new Plugin({ key: lineHints,
    state: {
      init: () => DecorationSet.empty,
      // Until the lines are known again, a hint keeps to the words it stands between.
      apply: (tr, hints) => tr.getMeta(lineHints) ? hintsAt(tr.doc, tr.getMeta(lineHints)) : hints.map(tr.mapping, tr.doc),
    },
    props: { decorations: state => lineHints.getState(state) },
  })]
} })

export function showLineHints(editor, positions) {
  const shown = lineHints.getState(editor.state).find().map(hint => hint.from).sort((a, b) => a - b)
  if (shown.length === positions.length && shown.every((from, i) => from === positions[i])) return
  editor.view.dispatch(editor.state.tr.setMeta(lineHints, positions))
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
    Code.extend({ excludes: '' }), Highlight, retained, direction, canvasPaste, canvasKeys(editLink), canvasLineHints,
  ]
}

const boardSchema = getSchema(canvasTextExtensions(null))
// HTML from outside, parsed into an inert element by the host, as a document of
// the same formats that pasting into text being edited makes. A break at the end
// of a block only says the block has ended, as in the page it came from.
export function readTextHtml(element) {
  const trim = node => {
    const content = node.content?.map(trim)
    if (['paragraph', 'heading'].includes(node.type) && content?.at(-1)?.type === 'hardBreak') content.pop()
    const { content: _content, ...rest } = node
    return { ...rest, ...(content?.length && { content }) }
  }
  const doc = DOMParser.fromSchema(boardSchema).parse(element)
  // Written out and read back: nodes of one document share their attributes.
  return trim(JSON.parse(JSON.stringify(doc.copy(cleanPasted(doc.content, boardSchema.marks)))))
}
