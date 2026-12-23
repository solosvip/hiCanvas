import { mountCanvasRenderer } from '../../renderer/index.js'
import { createConnectionContext, getShapeTextLayout } from '../../renderer/geometry.js'
import { createCanvasStore } from '../../model/index.js'
import { createTextFormatFixture } from './text-editing-fixture.js'

// The page's side of ./url-wrap-smoke.mjs (#730): web addresses in every kind of label, edited by the
// product's own view over the product's own renderer, and the lines of the box they are edited in
// read letter by letter against the lines the model draws on the board.
export const addresses = [
  'https://example.com/', 'https://example.com/articles/canvas-guide', 'http://example.com/a/b/c/d/e',
  'https://www.example.co.uk/path/to/page.html', 'https://example.com/search?q=canvas&lang=zh-CN',
  'https://example.com/p?id=12345&ref=home&utm_source=newsletter', 'https://example.com/#section-2',
  'https://github.com/example/repository/issues/730', 'https://docs.example.com/zh-cn/guides/getting-started',
  'https://example.com/files/2026/12/22/report-final-v2.pdf', 'https://example.com:8080/api/v1/users/42',
  'https://user@example.com/settings', 'https://example.com/%E4%B8%AD%E6%96%87',
  'https://sub.domain.example.org/very-long-slug-with-many-hyphens-here', 'https://example.com/a_b_c/under_score_path',
  'ftp://files.example.com/pub/releases/latest.tar.gz', 'mailto:someone@example.com?subject=hello',
  'https://example.com/watch?v=dQw4w9WgXcQ&t=42s', 'https://xn--fiqs8s.example/路径/页面', 'www.example.com/no-scheme/path',
]
export const fonts = ['draw', 'sans', 'serif', 'mono']
export const kinds = ['note', 'text', 'geo', 'arrow']

const commands = [
  { type: 'create_shape', id: 'shape:note', shapeType: 'note', x: 60, y: 60, text: 'x' },
  { type: 'create_shape', id: 'shape:text', shapeType: 'text', x: 400, y: 60, text: 'x', props: { w: 200, autoSize: false } },
  { type: 'create_shape', id: 'shape:geo', shapeType: 'geo', x: 60, y: 450, text: 'x', props: { w: 240, h: 240 } },
  { type: 'create_shape', id: 'shape:arrow', shapeType: 'arrow', x: 400, y: 600, text: 'x', props: { end: { x: 500, y: 0 } } },
]
const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
const rich = (words, link) => ({ type: 'doc', content: words.split('\n').map(line => ({ type: 'paragraph',
  ...(line && { content: [{ type: 'text', text: line, ...(link && { marks: [{ type: 'link', attrs: { href: line } }] }) }] }) })) })

// Each letter's place, from the one character there: a new line starts where the next one is lower.
export function renderedLines(element) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), range = document.createRange(), lines = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.length;) {
      const size = node.data.codePointAt(i) > 0xffff ? 2 : 1
      range.setStart(node, i)
      range.setEnd(node, i + size)
      const box = [...range.getClientRects()].findLast(rect => rect.width > 0)
      if (box && (!lines.length || box.top > lines.at(-1).top + box.height / 2)) lines.push({ top: box.top, text: '' })
      if (lines.length) lines.at(-1).text += node.data.slice(i, i + size)
      i += size
    }
  }
  return lines.map(line => line.text.trimEnd())
}

// The lines the board would draw of `shape` holding `richText`.
export const drawnLines = (shape, richText, context) => getShapeTextLayout({ ...shape, props: { ...shape.props, richText } }, context)
  .lines.map(line => line.text.trimEnd())

export async function openUrlWrapBoard() {
  window.__URL_WRAP__?.close()
  const store = createCanvasStore()
  store.loadStoreSnapshot(createTextFormatFixture(JSON.stringify(commands)).snapshot)
  const host = document.createElement('div')
  host.tabIndex = 0
  host.dataset.urlWrap = ''
  host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:10000;background:#fff;overflow:hidden'
  document.body.append(host)
  let id = null, epoch = 0
  const change = richText => { const shape = store.get(id); store.put([{ ...shape, props: { ...shape.props, richText } }]) }
  const renderer = mountCanvasRenderer(host, { store, textEditing: { onChange: change, onInputContext() {} } })
  const dom = () => host.querySelector('[data-canvas-text-editor] .tiptap')
  async function edit(kind, words, { font = 'draw', link = false, props = {} } = {}) {
    renderer.setTextEditing(null)
    id = `shape:${kind}`
    const shape = store.get(id), richText = rich(words, link)
    store.put([{ ...shape, props: { ...shape.props, ...props, font, richText } }])
    renderer.setTextEditing({ id, kind, content: richText, epoch: ++epoch })
    await document.fonts.ready
    await settle()
  }
  const modelLines = () => drawnLines(store.get(id), store.get(id).props.richText, createConnectionContext(store.allRecords()))
  const editor = () => dom().editor
  return window.__URL_WRAP__ = {
    edit, editorLines: () => renderedLines(dom()), modelLines, hints: () => dom().querySelectorAll('wbr').length,
    selection: () => { const { anchor, head } = editor().state.selection; return { anchor, head } },
    selected: () => { const { from, to } = editor().state.selection; return editor().state.doc.textBetween(from, to, '\n') },
    words: () => editor().state.doc.textBetween(0, editor().state.doc.content.size, '\n'),
    place: position => { editor().commands.focus(); editor().commands.setTextSelection(position) },
    // Where the letter at `offset` of the first paragraph is on the screen.
    pointAt: offset => { const at = editor().view.coordsAtPos(offset + 1, 1); return { x: at.left + 3, y: (at.top + at.bottom) / 2 } },
    close() { renderer.setTextEditing(null); renderer.unmount(); store.dispose(); host.remove(); delete window.__URL_WRAP__ },
  }
}

// Every address, in every kind of label and font: where the box's lines are not the board's.
export async function compareUrlLines() {
  const board = await openUrlWrapBoard(), differing = []
  let total = 0, wrapped = 0
  for (const kind of kinds) for (const font of fonts) for (const [i, address] of addresses.entries()) {
    await board.edit(kind, address, { font, link: i % 2 === 1 })
    const drawn = board.modelLines(), edited = board.editorLines()
    total++
    if (drawn.length > 1) wrapped++
    if (JSON.stringify(drawn) !== JSON.stringify(edited)) differing.push({ kind, font, address, drawn, edited })
  }
  board.close()
  return { total, wrapped, differing }
}
