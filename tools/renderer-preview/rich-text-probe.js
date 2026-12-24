import { generateHTML } from '@tiptap/core'
import { graphemeSegments } from 'unicode-segmenter/grapheme'
import { createCanvasSnapshot, createCanvasStore } from '../../model/index.js'
import { executeCanvasCommands } from '../../engine/index.js'
import { canvasFontStyle, mountCanvasRenderer, renderCanvasExport } from '../../renderer/index.js'
import { getShapeTextLayout, textLayout } from '../../renderer/geometry.js'
import { hasRightToLeft } from '../../renderer/text-bidi.js'
import { textEngine } from '../../renderer/text-measure.js'
import { canvasTextExtensions } from '../../renderer/text-schema.js'
import { createTextEditingView } from '../../renderer/text-editing-view.js'
import { richAligns, richCases, richParts, richSamples, richTextCorpus, richWrapSamples } from './rich-text-corpus.js'
import { comparable } from './on-linux.js'

const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
const check = (condition, message) => { if (!condition) throw new Error(message) }
const ignorable = /^[\s\u00ad\u200b-\u200f\u2060\ufeff]+$/u
const trimmed = text => text.replace(/[ \t\n]+$/u, '')
// A heading may not open a list item, so the editor never opens this record.
const refused = new Set(['itemHeading'])

// WebKit rounds the boxes of a range to whole pixels, more than once in a line that is itself
// between two: letters were read up to 2.41 px apart where they are painted alike. They are held to
// that, and the ends of every line, which it gives exactly, to `endLimits` (#709).
const letterLimits = () => textEngine() === 'webkit' ? { along: 2.5, vertical: 1.01 } : { along: 0.2, vertical: 0.05 }
// A line that begins inside a word: the editor's letters there keep the shapes they have within the
// word, the hand-drawn font's depend on their neighbours (up to 1.17 px), and the board's stand alone.
const endLimits = { whole: 0.2, cut: 1.25 }

function boardOf(items) {
  const { snapshot } = executeCanvasCommands(createCanvasSnapshot(), items.map(({ command }) => command))
  for (const { command, richText } of items) snapshot.store[command.id].props = { ...snapshot.store[command.id].props, richText }
  const store = createCanvasStore(); store.loadStoreSnapshot(snapshot)
  return { snapshot, store }
}

const notLetters = '[data-text-marker],[data-text-underline],[data-text-outline-copy],tspan[fill="none"]'
function textNodes(root) {
  const found = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(notLetters)) found.push(walker.currentNode)
  return found
}

// Boxes of the visible letters of one element, from left to right.
function letters(root) {
  const found = []
  for (const node of textNodes(root)) {
    // Of letters in a picture a range has neither top nor height in WebKit: their text element has.
    const picture = textEngine() === 'webkit' && node.parentElement.namespaceURI.endsWith('svg') && startOf(node)
    for (const { segment, index } of graphemeSegments(node.data)) {
      const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + segment.length)
      const boxes = [...range.getClientRects()], box = boxes.filter(rect => rect.width).at(-1) || boxes.at(-1)
      const { top, height } = picture || box || {}
      if (box) found.push({ text: segment, left: box.left, right: box.right, top, height })
    }
  }
  return found
}
// Where the first letter of a piece of text in a picture stands. The place of the letters after it is
// told without kerning, and of right-to-left ones in the order they are written: not used here.
function startOf(node) {
  const text = node.parentElement, matrix = text.getScreenCTM(), { x, y, height } = text.getExtentOfChar(0)
  const from = new DOMPoint(x, y).matrixTransform(matrix), to = new DOMPoint(x, y + height).matrixTransform(matrix)
  return { left: from.x, right: NaN, top: from.y, height: to.y - from.y }
}

// Where the text of an element begins and ends on each of its rows; of a picture, only where it
// begins. An element's own boxes are exact, so every piece of text is given one: whoever calls is
// done with the element.
function rowEnds(root, rowOf = () => 0) {
  const rows = [], picture = root.namespaceURI.endsWith('svg'), boxes = picture ? textNodes(root).map(startOf) : textNodes(root).flatMap(node => {
    const span = document.createElement('span'); node.replaceWith(span); span.append(node)
    return [...span.getClientRects()].filter(box => box.width)
  })
  for (const box of boxes) {
    const row = rows[rowOf(box)] ??= { left: Infinity, right: -Infinity }
    row.left = Math.min(row.left, box.left); row.right = Math.max(row.right, box.right)
  }
  return rows
}
const visible = list => list.filter(letter => !ignorable.test(letter.text)).sort((a, b) => a.left - b.left || a.right - b.right)
const areas = nodes => nodes.flatMap(node => [...node.getClientRects()]).filter(rect => rect.width > 0.01).map(({ x, y, width, height }) => ({ x, y, w: width, h: height })).sort((a, b) => a.y - b.y || a.x - b.x)

// What the browser makes of the record in the real editing view, or only of its
// markup and style where the editor refuses the content.
function edited(shape, store, host, refuses) {
  const layout = getShapeTextLayout(shape)
  let view, node
  if (refuses) {
    const [textAlign, justifyContent] = { middle: ['center', 'center'], end: ['end', 'flex-end'] }[layout.align] || ['start', 'flex-start']
    node = document.createElement('div'); node.dataset.canvasTextEditor = ''
    node.innerHTML = `<div class="tiptap">${generateHTML(shape.props.richText, canvasTextExtensions(shape.props.richText))}</div>`
    Object.assign(node.style, canvasFontStyle(shape.props.font), { textAlign, justifyContent, fontSize: `${layout.size}px`, lineHeight: `${layout.lineHeight}px`,
      left: `${shape.x + (shape.type === 'geo' ? layout.padding : layout.x)}px`, top: `${shape.y + layout.y}px`, width: layout.autoSize ? 'max-content' : `${shape.type === 'geo' ? shape.props.w - layout.padding * 2 : layout.w}px` })
    node.style.setProperty('--canvas-text-digit', `${shape.props.font === 'draw' ? 0.68 : 0.6}em`)
    node.style.setProperty('--canvas-text-bold-axes', canvasFontStyle(shape.props.font, 700).fontVariationSettings)
    node.toggleAttribute('data-fit', Boolean(layout.fit))
    host.append(node)
  } else {
    view = createTextEditingView(host, store, {})
    view.update({ id: shape.id, epoch: 1, kind: 'rich', content: shape.props.richText }, { x: 0, y: 0, z: 1 })
    node = host.querySelector('[data-canvas-text-editor]')
  }
  const lines = []
  for (const block of node.querySelectorAll('p,h1,h2,h3,h4,h5,h6')) {
    const frame = block.getBoundingClientRect(), height = Number.parseFloat(getComputedStyle(block).lineHeight), count = Math.max(1, Math.round(frame.height / height))
    const rows = Array.from({ length: count }, () => [])
    const rowOf = box => Math.min(count - 1, Math.max(0, Math.round((box.top + box.height / 2 - frame.y - height / 2) / height)))
    for (const letter of letters(block)) rows[rowOf(letter)].push(letter)
    const ends = rowEnds(block, rowOf)
    rows.forEach((row, i) => {
      const text = row.map(letter => letter.text).join('')
      const before = i ? rows[i - 1].map(letter => letter.text).join('') : ' '
      lines.push({ text: trimmed(text), spaced: text !== text.trim(), cut: !/\s$/u.test(before), letters: visible(row), ends: ends[i] })
    })
  }
  const result = { layout, lines, marks: areas([...node.querySelectorAll('mark')]), height: node.getBoundingClientRect().height }
  view?.dispose(); node.remove()
  return result
}

// Node and browser layout bit for bit, asked with the first part; then for every sample of `part` (richParts): line
// breaks, letter positions and highlights on the board, in the editing view and in SVG exports.
export async function runRichTextProbe(expectedCorpus, part) {
  const corpus = expectedCorpus && richTextCorpus({ textLayout, getShapeTextLayout })
  check(!corpus || JSON.stringify(corpus) === JSON.stringify(expectedCorpus), '浏览器与Node的带格式文字排版未逐位相同')
  const counts = { cases: 0, lines: 0, letters: 0, marks: 0 }, failures = []
  const worst = { board: 0, svg: 0, vertical: 0, height: 0, mark: 0, snappedMark: 0, ends: 0 }
  const limits = letterLimits()
  const measure = (name, value, limit, label) => { worst[name] = Math.max(worst[name], value); if (value > limit) failures.push(label()) }
  function compareLine(name, where, expected, actual, offset, vertical) {
    const order = list => list.map(letter => letter.text).join('')
    if (order(expected) !== order(actual)) { failures.push(`${where}${name}字形次序 ${order(expected)} / ${order(actual)}`); return }
    expected.forEach((letter, i) => {
      counts.letters++
      const x = actual[i].left - offset.x, y = actual[i].top - offset.y, label = () => `${where}${name}「${letter.text}」${letter.left},${letter.top} / ${x},${y}`
      measure(name, Math.abs(letter.left - x), limits.along, label)
      if (vertical) measure('vertical', Math.abs(letter.top - y), limits.vertical, label)
    })
  }
  function compareShape(where, shape, store, host, svg, offset, refuses) {
    const native = edited(shape, store, host, refuses), { layout } = native, texts = layout.lines.map(line => trimmed(line.text))
    const node = host.querySelector(`[data-shape-id="${shape.id}"]`), painted = [...node.querySelectorAll('[data-text-line],[data-note-line]')]
    // The first group of an exported shape belongs to the background pass.
    const group = [...svg.querySelectorAll(`[data-export-shape="${shape.id}"]`)].at(-1), exported = [...group.querySelectorAll('[data-text-line]')]
    counts.cases++; counts.lines += texts.length
    if (JSON.stringify(texts) !== JSON.stringify(native.lines.map(line => line.text))) { failures.push(`${where}断行 ${JSON.stringify(texts)} / ${JSON.stringify(native.lines.map(line => line.text))}`); return }
    if (painted.length !== texts.length || exported.length !== texts.length) { failures.push(`${where}行数 ${painted.length}、${exported.length}，应为 ${texts.length}`); return }
    measure('height', Math.abs(native.height - layout.h), 0.3, () => `${where}高度 ${layout.h} / ${native.height}`)
    native.lines.forEach((line, i) => {
      const own = visible(letters(painted[i]))
      compareLine('board', where, line.letters, own, { x: 0, y: 0 }, true)
      compareLine('svg', where, own, visible(letters(exported[i])), offset, false)
      if (textEngine() !== 'webkit' || line.spaced || !line.ends) return
      // Spaces at the end of a line hang over it in the editor and are not drawn on the board.
      const mine = rowEnds(painted[i])[0], drawn = rowEnds(exported[i])[0], width = ({ left, right }, x = 0) => `${left - x}～${right - x}`
      const picture = bounds => Number.isNaN(bounds.right)
      if (hasRightToLeft(texts[i]) && (picture(mine) || picture(drawn))) return
      const apart = (a, b, x = 0) => Math.max(Math.abs(a.left - b.left + x), Math.abs(a.right - b.right + x) || 0)
      measure('ends', apart(line.ends, mine), endLimits[line.cut ? 'cut' : 'whole'], () => `${where}画板行首尾「${texts[i]}」${width(line.ends)} / ${width(mine)}`)
      measure('ends', apart(mine, drawn, offset.x), endLimits.whole, () => `${where}导出行首尾「${texts[i]}」${width(mine)} / ${width(drawn, offset.x)}`)
    })
    const board = areas([...node.querySelectorAll('[data-text-highlight],[data-text-line] span,[data-note-line] span')].filter(item => item.style.background || item.namespaceURI.endsWith('svg')))
    const drawn = areas([...group.querySelectorAll('[data-text-highlight]')]).map(rect => ({ ...rect, x: rect.x - offset.x, y: rect.y - offset.y }))
    // Boxes of the page are snapped when painted, SVG shapes hold the snapped box.
    const snapped = native.marks.map(({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(x + w) - Math.round(x), h: Math.round(y + h) - Math.round(y) }))
    // An edge that rests on half a pixel may round either way.
    for (const [list, expected, limit] of [shape.type === 'arrow' ? [board, snapped, 1] : [board, native.marks, 0.2], [drawn, snapped, 1]]) {
      if (list.length !== native.marks.length) { failures.push(`${where}高亮 ${list.length} 块，应为 ${native.marks.length}`); continue }
      expected.forEach((rect, i) => { counts.marks++; measure(limit < 1 ? 'mark' : 'snappedMark', Math.max(...['x', 'y', 'w', 'h'].map(key => Math.abs(rect[key] - list[i][key]))), limit, () => `${where}高亮 ${JSON.stringify(rect)} / ${JSON.stringify(list[i])}`) })
    }
  }
  const host = document.createElement('div'), scratch = document.createElement('div')
  host.style.cssText = 'position:fixed;left:0;top:0;width:4200px;height:3800px;overflow:hidden'; scratch.style.cssText = 'position:fixed;left:0;top:0'
  document.body.append(host, scratch)
  // One exported picture may not exceed 16 megapixels.
  const cell = { w: 690, h: 630, columns: 6 }, page = 36
  try {
    const [font, type] = richParts[part]
    const all = richCases().filter(item => item.font === font).map((item, i) => ({ ...item, align: type === 'arrow' ? 'middle' : richAligns[i % 3] }))
      .filter(item => comparable(JSON.stringify(item.richText)))
    for (let from = 0; from < all.length; from += page) {
      const place = i => ({ x: i % cell.columns * cell.w, y: Math.floor(i / cell.columns) * cell.h })
      const cases = all.slice(from, from + page).map((item, i) => ({ ...item,
        command: { type: 'create_shape', id: `shape:rich-${i}`, shapeType: type, ...place(i), props: {
          text: { font, size: 'm', autoSize: !item.w, w: item.w || 100, textAlign: item.align },
          geo: { font, size: 'm', w: item.w ? item.w + 32 : 460, h: 300, align: item.align, verticalAlign: 'middle' },
          note: { font, size: 'm', align: item.align, verticalAlign: 'start' },
          arrow: { font, size: 'm', kind: 'arc', start: { x: 0, y: 300 }, end: { x: 600, y: 300 } },
        }[type] } }))
      const { snapshot, store } = boardOf(cases), view = mountCanvasRenderer(host, { store })
      const exported = await renderCanvasExport(snapshot, { format: 'svg', document, host })
      const svg = document.importNode(new DOMParser().parseFromString(new TextDecoder().decode(exported.bytes), 'image/svg+xml').documentElement, true)
      svg.querySelectorAll('style,[data-text-outline-copy]').forEach(node => node.remove()); scratch.append(svg)
      await settle()
      const box = svg.getBoundingClientRect(), [x, y] = svg.getAttribute('viewBox').split(' ').map(Number), offset = { x: box.x - x, y: box.y - y }
      for (const { command, name, w, align } of cases) {
        compareShape(`${font}/${type}/${name}/${w || '自动'}/${align} `, store.get(command.id), store, host, svg, offset, refused.has(name))
      }
      view.unmount(); svg.remove()
    }
  } finally { host.remove(); scratch.remove() }
  check(!failures.length, `带格式文字与浏览器排版有 ${failures.length} 处不同：${failures.slice(0, 8).join('；')}`)
  return { ...corpus && { bitExact: true, corpus: corpus.length }, ...counts, worst }
}

// One screen of samples. The same screen is captured from the board, the real
// editing views and an export, because list markers cannot be read from the DOM.
export async function showRichSheet(type, font) {
  const names = ['plain', 'everything', 'kerning', 'tabs', 'headingMarks', 'headingLast', 'nested', 'numbers', 'numbersNested', 'mixedLists', 'itemMarks', 'listAround', 'hebrewMixed', 'hebrewNumbers', 'hebrewMarks', 'arabicMarks', 'rtlList', 'numbers9', 'code', 'highlight']
  const columns = type === 'note' ? 6 : 4, pitch = type === 'note' ? { x: 210, y: 250 } : { x: 315, y: 156 }
  const place = i => ({ x: 8 + i % columns * pitch.x, y: 8 + Math.floor(i / columns) * pitch.y })
  const all = names.slice(0, type === 'note' ? 18 : 20).map((name, i) => ({ richText: richSamples[name] || richWrapSamples[name], command: {
    type: 'create_shape', id: `shape:sheet-${i}`, shapeType: type, ...place(i), props: {
    text: { font, size: 's', autoSize: false, w: 300, textAlign: richAligns[i % 3] },
    geo: { font, size: 's', w: 300, h: 148, align: richAligns[i % 3], verticalAlign: 'middle' },
    note: { font, size: 's', align: richAligns[i % 3], verticalAlign: 'middle' },
  }[type] } }))
  const items = all.filter(item => comparable(JSON.stringify(item.richText)))
  const { snapshot, store } = boardOf(items), host = document.createElement('div')
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#fff;overflow:hidden'
  document.body.append(host)
  const view = mountCanvasRenderer(host, { store }), editors = []
  let picture
  await settle()
  window.__HICANVAS_RICH_SHEET__ = {
    async edit() {
      for (const { command, richText } of items) {
        host.querySelector(`[data-shape-id="${command.id}"]`).setAttribute('data-shape-editing-text', '')
        const editor = createTextEditingView(host, store, {}); editors.push(editor)
        editor.update({ id: command.id, epoch: 1, kind: 'rich', content: richText }, { x: 0, y: 0, z: 1 })
      }
      await settle(); document.activeElement?.blur(); getSelection().removeAllRanges()
      // Text only: every one of these views would show its own format bar.
      host.querySelectorAll('[data-text-toolbar]').forEach(bar => bar.remove()); await settle()
    },
    async export() {
      const { bytes, mime } = await renderCanvasExport(snapshot, { format: 'svg', document, host, bounds: { x: 0, y: 0, w: innerWidth, h: innerHeight }, scale: 1 }), url = URL.createObjectURL(new Blob([bytes], { type: mime }))
      picture = document.createElement('img'); picture.src = url; picture.style.cssText = `position:fixed;left:0;top:0;width:${innerWidth}px;height:${innerHeight}px;z-index:2147483647;background:#fff`
      await picture.decode(); document.body.append(picture); URL.revokeObjectURL(url); await settle()
    },
    close() { editors.forEach(editor => editor.dispose()); view.unmount(); picture?.remove(); host.remove(); delete window.__HICANVAS_RICH_SHEET__ },
  }
}
