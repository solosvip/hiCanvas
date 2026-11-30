import { createElement as h } from 'react'
import { bullet, formatLayers, highlightCorners, markerStyle } from './text-format.js'
import { fontMetrics } from './text-measure.js'
import { lineHighlights, linePieces } from './text-pieces.js'
import { textHighlightColors, textLinkColor } from './text-tokens.js'

// Where Chromium draws lines across text, in whole pixels from the baseline. SVG
// text would draw them thicker and between pixels.
const lineThickness = size => Math.max(1, Math.floor(size / 10))
const underlineTop = size => Math.max(1, Math.ceil(size / 20))
const strikeTop = (size, { ascent }) => Math.round(ascent * 2 / 3 - size / 20) - ascent
const linked = run => run.link !== undefined
const linkPaint = run => linked(run) && { fill: textLinkColor }

function marker(item, font, paint, key) {
  const named = { key, 'data-text-marker': item.kind }
  return item.kind === 'decimal'
    ? h('text', { ...named, x: item.x, y: item.top + item.baseline, fontSize: item.size, style: { ...markerStyle(font), whiteSpace: 'pre' } }, item.text)
    : h('g', named, bullet(item, Math.round(item.x), Math.round(item.top), paint))
}

function highlight({ left, top, width, height, starts, ends }, line, theme, key) {
  const x = Math.round(line.left + left), y = Math.round(line.top + top), right = Math.round(line.left + left + width), bottom = Math.round(line.top + top + height)
  const [a, b, c, d] = highlightCorners(starts, ends).map(value => Math.min(value, (right - x) / 2, (bottom - y) / 2))
  const arc = (r, px, py) => r ? `A${r},${r} 0 0 1 ${px},${py}` : ''
  return h('path', { key, 'data-text-highlight': '', fill: textHighlightColors[theme], d: `M${x + a},${y}H${right - b}${arc(b, right, y + b)}V${bottom - c}${arc(c, right - c, bottom)}H${x + d}${arc(d, x, bottom - d)}V${y + a}${arc(a, x + a, y)}Z` })
}

// One group, shaped as a whole from its first letter.
function words({ left, width, rtl, pieces }, line, font, { key, y, underline = false }) {
  return h('text', { key, y, fontSize: line.size, style: { whiteSpace: 'pre', ...(rtl && { direction: 'rtl', unicodeBidi: 'bidi-override' }) } },
    pieces.map(({ text, run }, i) => formatLayers(run, line, font, { underline, strike: false })
      .reduceRight((child, { style }, depth) => h('tspan', { key: i, ...(!i && !depth && { x: line.left + left + (rtl ? width : 0) }), ...linkPaint(run), style }, child), text)))
}

// An underline leaves gaps around descenders, which only the browser knows. It is
// drawn with its text, through a window of the right thickness.
function underlines(group, line, font, key) {
  const row = Math.round(line.top + line.baseline), y = row + underlineTop(line.size), height = lineThickness(line.size)
  return group.pieces.filter(({ run, width }) => (run.underline || linked(run)) && width > 0).map(({ left, width }, i) => {
    const x = line.left + left
    return h('svg', { key: `${key}-${i}`, 'data-text-underline': '', 'aria-hidden': true, x, y, width, height, viewBox: `${x} ${y} ${width} ${height}` }, words(group, line, font, { key: 'text', y: row, underline: true }))
  })
}

function strikes(group, line, font, key) {
  const row = Math.round(line.top + line.baseline)
  return group.pieces.filter(({ run }) => run.strike).map(({ run, left, width }, i) => h('rect', { key: `${key}-${i}`, 'data-text-strike': '', ...linkPaint(run),
    x: line.left + left, y: row + strikeTop(line.size, fontMetrics({ font, weight: run.weight, style: run.style, size: line.size })), width, height: lineThickness(line.size) }))
}

// Lines of text in an SVG document: explicit baselines and group positions, for SVG
// treats tabs as spaces and has no inline backgrounds. Everything but letters rests
// on whole pixels of the shape, which is where the page paints it.
export function svgLines(lines, font, paint, theme) {
  return lines.map((line, i) => {
    const placed = linePieces(line, font), groups = placed.filter(group => !group.tab)
    return h('g', { key: i, 'data-text-line': i },
      line.markers?.map((item, j) => marker(item, font, paint, `marker-${j}`)),
      lineHighlights(line, font, placed).map((area, j) => highlight(area, line, theme, `highlight-${j}`)),
      groups.flatMap((group, j) => underlines(group, line, font, `underline-${j}`)),
      groups.map((group, j) => words(group, line, font, { key: `text-${j}`, y: line.top + line.baseline })),
      groups.flatMap((group, j) => strikes(group, line, font, `strike-${j}`)))
  })
}
