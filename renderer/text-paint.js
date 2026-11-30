import { createElement as h } from 'react'
import { canvasFontStyle } from './font-families.js'
import { bullet, formatLayers, highlightCorners, markerStyle } from './text-format.js'
import { lineHighlights, linePieces } from './text-pieces.js'
import { textHighlightColors, textLinkColor } from './text-tokens.js'

const pageCorners = (starts, ends) => highlightCorners(starts, ends).map(value => `${value}px`).join(' ')

// Code has its own ascent and descent. Without a line height of its own it can
// not move the baseline of the line that holds it.
function pageRun(run, text, line, { font, theme }, key, background = run.highlight) {
  const layers = formatLayers(run, line, font), inner = {
    ...(run.code && { lineHeight: 0 }),
    ...(background && { background: textHighlightColors[theme], borderRadius: pageCorners(run.opens, run.closes) }),
  }
  return layers.reduceRight((child, { link, style }, i) => h('span', { key, style: { ...style, ...(link && { color: textLinkColor }), ...(i === layers.length - 1 && inner) } }, child), text)
}

function pageMarker(marker, line, font, key) {
  const style = { position: 'absolute', left: marker.x - line.left, top: marker.top - line.top }
  const named = { key, 'data-text-marker': marker.kind, 'aria-hidden': true }
  return marker.kind === 'decimal'
    ? h('span', { ...named, style: { ...markerStyle(font), ...style, fontSize: marker.size, lineHeight: `${marker.height}px` } }, marker.text)
    : h('svg', { ...named, overflow: 'visible', width: marker.side, height: marker.side, style }, bullet(marker, 0, 0, 'currentColor'))
}

// A line with right-to-left text is placed group by group, because the layout
// already decided its visual order.
function orderedLine(line, { font, theme }) {
  const groups = linePieces(line, font)
  return [
    ...lineHighlights(line, font, groups).map(({ left, top, width, height, starts, ends }, i) => h('span', { key: `highlight-${i}`, 'data-text-highlight': '', style: { position: 'absolute', left, top, width, height, background: textHighlightColors[theme], borderRadius: pageCorners(starts, ends) } })),
    ...groups.filter(group => !group.tab).map(({ left, width, rtl, pieces }, i) => h('span', { key: i, style: { position: 'absolute', left, top: 0, width, direction: rtl ? 'rtl' : 'ltr', unicodeBidi: 'bidi-override' } },
      pieces.map(({ run, text }, j) => pageRun(run, text, line, { font, theme }, j, false)))),
  ]
}

// Every calculated line is kept intact; the browser only paints glyphs, never
// chooses another line break.
export function TextLines({ lines, font, theme, name = 'data-text-line' }) {
  const paint = { font, theme }
  return lines.map((line, i) => h('div', { key: i, [name]: i, style: { ...canvasFontStyle(font, line.weight), position: 'absolute', left: line.left, top: line.top, height: line.height,
    fontSize: line.size, lineHeight: `${line.height}px`, whiteSpace: 'pre', tabSize: 2 } },
  line.markers?.map((marker, j) => pageMarker(marker, line, font, `marker-${j}`)),
  line.order ? orderedLine(line, paint) : line.runs.map((run, j) => pageRun(run, run.text, line, paint, j))))
}
