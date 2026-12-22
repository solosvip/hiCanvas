import { createElement as h } from 'react'
import { framePaint } from './palette.js'
import { brokenLines, INHERITED_TEXT } from './dom-lines.js'
import { onPagePixel } from './text-svg.js'
import { textEngine } from './text-measure.js'
import { measureFrameTitle, FRAME_TITLE_BOX, FRAME_TITLE_LABEL, FRAME_TITLE_TEXT } from './frame-title-measure.js'

// A frame's title in an export, as the page paints it at its own size (#274): spaces
// kept, each line of the name on its own line, a line too long cut where the browser
// cuts it and ended with its ellipsis. The page is laid out unseen and read back.
// 2026-12-04 对照隔离旧版（合成画板、断外网，读导出的 SVG）：画框单独导出时旧版连框带标题
// 一起丢掉；和别的对象一起导出时，标题底在 (-6,-30)、字是 Arial、按数学基线摆、不省略，
// 和它画面上 (-7,-28) 的标题不同。这里跟画面走。
const LEFT = -7, TOP = -28, HEIGHT = 28

export function measureFrameTitleExport(doc, host, name, frameWidth) {
  const label = name || 'Frame', width = Math.min(measureFrameTitle(label), frameWidth + 16)
  const source = doc.defaultView.getComputedStyle(host?.querySelector?.('[data-canvas-renderer]') || host || doc.documentElement)
  const root = doc.createElement('div')
  root.setAttribute('aria-hidden', 'true'); root.inert = true
  for (const property of [...INHERITED_TEXT, 'line-height', 'font-weight']) root.style.setProperty(property, source.getPropertyValue(property))
  Object.assign(root.style, { position: 'fixed', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none', contain: 'layout style paint' },
    { ...FRAME_TITLE_TEXT, fontSize: `${FRAME_TITLE_TEXT.fontSize}px` })
  // Twice: the letters as shown, and with a mark of no size where each line begins,
  // which stands on that line's baseline.
  const [shown, marked] = [false, true].map(mark => {
    const box = doc.createElement('div'), span = doc.createElement('span')
    Object.assign(box.style, { ...FRAME_TITLE_BOX, height: `${FRAME_TITLE_BOX.height}px`, width: `${width}px` })
    // Every letter is measured where it would stand: WebKit reports none of those its
    // ellipsis has taken, and the name would look as if it fitted (#709).
    Object.assign(span.style, FRAME_TITLE_LABEL, { textOverflow: 'clip' })
    label.split('\n').forEach((line, i, all) => {
      if (mark) span.append(Object.assign(doc.createElement('i'), { style: 'display:inline-block;width:0;height:0' }))
      span.append(doc.createTextNode(i < all.length - 1 ? `${line}\n` : line))
    })
    if (!mark) span.normalize()
    box.append(span); root.append(box)
    return { box, span }
  })
  doc.body.append(root)
  try {
    const origin = shown.box.getBoundingClientRect(), style = doc.defaultView.getComputedStyle(shown.span)
    const right = shown.span.getBoundingClientRect().right - parseFloat(style.paddingRight), context = doc.createElement('canvas').getContext('2d')
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const ellipsis = context.measureText('…').width, marks = [...marked.span.querySelectorAll('i')]
    // The marked copy stands below the shown one: its lines are read from its own top.
    const marksTop = marked.box.getBoundingClientRect().top
    // Nothing wraps: each line of the name that has letters is one line on the page, in order.
    const placed = brokenLines(shown.span.firstChild, doc)
    let next = 0
    const lines = label.split('\n').map((text, i) => {
      const line = text ? placed[next++] : null
      if (!line) return null
      // Where the ranges are all there is in WebKit, a letter may end up to a pixel short of them.
      const slack = textEngine() === 'webkit' && !line.exact ? 1 : .01
      const over = line.letters.some(letter => letter.right > right + slack)
      const kept = over ? line.letters.filter(letter => letter.right + ellipsis <= right + slack) : line.letters
      const cut = over && (kept.length ? Math.max(...kept.map(letter => letter.right)) : line.left) - origin.left
      return { x: line.left - origin.left, y: onPagePixel(marks[i].getBoundingClientRect().top - marksTop), text, ...(over && { cut }) }
    })
    return { width, lines: lines.filter(Boolean) }
  } finally { root.remove() }
}

// Cut where the page cuts: the whole line is written (letters keep the shapes they take
// beside their neighbours) and hidden past the cut, and the ellipsis follows. A joined letter
// whose stroke runs past its width loses that sliver (the page draws kept letters whole):
// one column of pixels on a right-to-left name, measured in the details check.
export function exportFrameTitle({ width, lines }, id, theme) {
  const paint = framePaint(theme)
  const letters = { fontFamily: FRAME_TITLE_TEXT.fontFamily, fontSize: FRAME_TITLE_TEXT.fontSize, fill: paint.title, xmlSpace: 'preserve',
    style: { whiteSpace: 'pre', textSpacingTrim: FRAME_TITLE_TEXT.textSpacingTrim, textAutospace: FRAME_TITLE_TEXT.textAutospace } }
  return h('svg', { x: LEFT, y: TOP, width, height: HEIGHT, overflow: 'hidden' },
    h('rect', { width, height: FRAME_TITLE_BOX.height, rx: FRAME_TITLE_BOX.borderRadius, fill: paint.titleBackground }),
    lines.map(({ x, y, text, cut }, i) => {
      const line = h('text', { ...letters, x, y }, text)
      if (cut === undefined) return h('g', { key: i }, line)
      const clip = `${id}-title-${i}`
      return h('g', { key: i }, h('clipPath', { id: clip }, h('rect', { width: cut, height: HEIGHT })),
        h('g', { clipPath: `url(#${clip})` }, line), h('text', { ...letters, x: cut, y }, '…'))
    }))
}
