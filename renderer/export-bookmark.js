import { createElement as h } from 'react'
import { LinkIcon } from './bookmark.js'
import { cardRadius } from './text-tokens.js'
import { cardPaint } from './palette.js'
import { alphaFill } from './card-shadow.js'

const inherited = ['--font-body-md', 'letter-spacing', 'word-spacing', 'text-spacing-trim', 'text-autospace', 'word-break', 'line-break', 'font-style', 'font-kerning', 'font-feature-settings', 'font-variant', 'text-align', 'text-transform', 'direction']
const graphemes = text => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)]

// The lines the browser broke the text of `node` into, where each begins, and how
// far each letter reaches. Spaces it collapsed have no width and are left out.
function brokenLines(node, doc) {
  const range = doc.createRange(), lines = []
  for (const { segment, index } of graphemes(node.data)) {
    range.setStart(node, index); range.setEnd(node, index + segment.length)
    const rect = range.getClientRects()[0]
    if (!rect?.width) continue
    let line = lines.at(-1)
    if (!line || rect.top > line.top + 1) lines.push(line = { top: rect.top, left: rect.left, letters: [] })
    line.left = Math.min(line.left, rect.left)
    line.letters.push({ text: /\s/u.test(segment) ? ' ' : segment, right: rect.right })
  }
  return lines
}

// What the card looks like once the browser has laid it out, in the card's own
// pixels. The browser moves boxes and baselines to whole ones, and so do we.
export function measureBookmark(doc, host, markup, { w, h: height }) {
  const source = doc.defaultView.getComputedStyle(host?.querySelector?.('[data-canvas-renderer]') || host || doc.documentElement)
  const container = doc.createElement('div')
  container.setAttribute('aria-hidden', 'true'); container.inert = true
  for (const name of inherited) container.style.setProperty(name, source.getPropertyValue(name))
  Object.assign(container.style, { position: 'fixed', left: '0', top: '0', width: `${w}px`, height: `${height}px`, overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none', contain: 'strict' })
  container.innerHTML = markup
  doc.body.append(container)
  try {
    const card = container.firstElementChild, origin = card.getBoundingClientRect(), context = doc.createElement('canvas').getContext('2d')
    const find = name => card.querySelector(`[data-bookmark-${name}]`), style = node => doc.defaultView.getComputedStyle(node)
    const place = rect => ({ x: Math.round(rect.left - origin.left), y: Math.round(rect.top - origin.top), right: Math.round(rect.right - origin.left), bottom: Math.round(rect.bottom - origin.top) })
    const box = node => node && place(node.getBoundingClientRect())
    const result = { area: find('preview') && { ...box(find('preview')), kind: find('preview').dataset.bookmarkPreview }, copy: box(find('copy')), icons: [], texts: [], lang: doc.documentElement.lang || undefined }
    for (const node of card.querySelectorAll('[data-bookmark-link-icon], [data-bookmark-favicon]')) result.icons.push({ kind: node.dataset.bookmarkFavicon === undefined ? 'link' : 'favicon', ...box(node) })
    const tile = find('tile'); if (tile) result.tile = box(tile)
    for (const node of card.querySelectorAll('[data-bookmark-title], [data-bookmark-description], [data-bookmark-url]')) {
      const at = node.getBoundingClientRect(), clip = node.parentElement.getBoundingClientRect(), font = style(node)
      // A description without room stands in the next column, out of sight.
      if (!node.firstChild || at.left >= clip.right) continue
      // The same box and the same lines, but without the browser's own ellipsis:
      // letters that gave way to one could not be found.
      Object.assign(node.style, { boxSizing: 'border-box', height: `${at.height}px`, maxHeight: 'none', textOverflow: 'clip', ...(node.dataset.bookmarkUrl === undefined && { display: 'block', webkitLineClamp: 'none' }) })
      context.font = `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily}`
      const ascent = Math.round(context.measureText('x').fontBoundingBoxAscent), ellipsis = context.measureText('…').width
      const lines = brokenLines(node.firstChild, doc), shown = lines.filter(line => line.top < at.bottom - 1)
      shown.forEach((line, i) => {
        const last = i === shown.length - 1, over = line.letters.at(-1).right > at.right + .01
        const cut = last && (shown.length < lines.length || over)
        let letters = cut ? line.letters.filter(letter => letter.right + ellipsis <= at.right + .01) : line.letters
        while (letters.at(-1)?.text === ' ') letters = letters.slice(0, -1)
        const left = line.left - origin.left
        result.texts.push({ x: left, y: Math.round(line.top - origin.top + ascent), size: parseFloat(font.fontSize), weight: font.fontWeight, family: font.fontFamily, text: letters.map(letter => letter.text).join(''),
          ...(cut && { ellipsis: letters.length ? letters.at(-1).right - origin.left : left }) })
      })
    }
    return result
  } finally { container.remove() }
}

const ring = (x0, y0, x1, y1, tops, bottoms = 0) => `M${x0 + tops},${y0}H${x1 - tops}A${tops},${tops} 0 0 1 ${x1},${y0 + tops}V${y1 - bottoms}A${bottoms},${bottoms} 0 0 1 ${x1 - bottoms},${y1}H${x0 + bottoms}A${bottoms},${bottoms} 0 0 1 ${x0},${y1 - bottoms}V${y0 + tops}A${tops},${tops} 0 0 1 ${x0 + tops},${y0}Z`

// The card as drawn by the page (bookmark.js), without the page: letters stay
// letters, and a picture of any size is sharp.
export function exportBookmark({ layout, image, favicon }, { w, h: height }, id, theme) {
  const paint = cardPaint(theme), { area, copy, tile } = layout, inside = `${id}-card`
  const at = ({ x, y, right, bottom }) => ({ x, y, width: right - x, height: bottom - y })
  return h('g', { 'data-bookmark': '', lang: layout.lang },
    h('rect', { width: w, height, rx: cardRadius, ...alphaFill(paint.background) }),
    h('path', { d: ring(0, 0, w, height, cardRadius, cardRadius) + ring(1, 1, w - 1, height - 1, cardRadius - 1, cardRadius - 1), fillRule: 'evenodd', ...alphaFill(paint.border) }),
    h('clipPath', { id: inside }, h('rect', { x: 1, y: 1, width: w - 2, height: height - 2, rx: cardRadius - 1 })),
    h('g', { clipPath: `url(#${inside})` },
      area ? [
        h('path', { key: 'line', d: ring(area.x, area.y, area.right, area.bottom, 4) + ring(area.x + 1, area.y + 1, area.right - 1, area.bottom - 1, 3), fillRule: 'evenodd', ...alphaFill(paint.line) }),
        area.kind === 'blank' ? h('rect', { key: 'blank', ...at(area), ...alphaFill(paint.muted) }) : null,
        area.kind === 'image' && image && area.bottom - 1 > area.y ? h('image', { key: 'image', href: image, ...at({ ...area, bottom: area.bottom - 1 }), preserveAspectRatio: 'xMidYMid slice' }) : null,
        h('rect', { key: 'divider', ...at({ ...area, y: area.bottom - 1 }), ...alphaFill(paint.muted) }),
      ] : null,
      h('rect', { ...at(copy), ...alphaFill(paint.copy) }),
      tile ? h('rect', { ...at(tile), rx: 4, ...alphaFill(paint.background) }) : null,
      layout.icons.map((icon, i) => icon.kind === 'favicon' && favicon
        ? h('image', { key: `icon-${i}`, href: favicon, ...at(icon), preserveAspectRatio: 'none' })
        : h(LinkIcon, { key: `icon-${i}`, x: icon.x, y: icon.y, stroke: paint.ink })),
      layout.texts.map(({ x, y, size, weight, family, text, ellipsis }, i) => h('text', { key: `text-${i}`, x, y, fontSize: size, fontWeight: weight, fontFamily: family, fill: paint.ink, style: { whiteSpace: 'pre', textSpacingTrim: 'space-all', textAutospace: 'no-autospace' } },
        text, ellipsis === undefined ? null : h('tspan', { x: ellipsis }, '…')))))
}
