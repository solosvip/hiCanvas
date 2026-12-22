import { createElement as h } from 'react'
import { moveLines, textLayout } from './text.js'
import { noteLayout } from './note-layout.js'
import { geoLabelLayout } from './geo-label.js'
import { onPagePixel, svgLines } from './text-svg.js'
import { colorPaint, noteLabelPaint, notePaint } from './palette.js'
import { exportOutline } from './text-outline.js'
import { plainId } from './export-ids.js'

// The page paints these labels as HTML, whose letters stand on its pixels (onPagePixel).
// (An arrow's label is SVG on the page too, and stands where it was laid out.)
const standing = item => ({ ...item, y: onPagePixel(item.top + item.baseline) })
const pageLines = lines => lines.map(line => ({ ...standing(line), ...(line.markers && { markers: line.markers.map(standing) }) }))

export function exportText(shape, records, theme) {
  const p = shape.props
  if (shape.type === 'text') {
    const layout = textLayout(p), paint = colorPaint(p, theme).text
    return h('g', { fill: paint, transform: `scale(${layout.scale})` }, svgLines(pageLines(layout.lines), p.font || 'sans', paint, theme, exportOutline(theme, plainId(shape))))
  }
  if (shape.type === 'geo') {
    const layout = geoLabelLayout(p), paint = colorPaint({ color: p.labelColor || p.color }, theme).text
    return h('g', { fill: paint }, svgLines(pageLines(moveLines(layout.lines, layout.x, layout.y)), p.font || 'sans', paint, theme, exportOutline(theme, plainId(shape))))
  }
  const layout = noteLayout(p), name = records[`user:${p.textFirstEditedBy}`]?.name || ''
  const author = name.trim().split(/\s+/u)[0], paint = noteLabelPaint(p, theme), hasText = layout.lines.some(line => line.text.trim())
  return h('g', { transform: `scale(${layout.scale})`, fill: paint },
    svgLines(pageLines(layout.lines), p.font || 'draw', paint, theme),
    author && hasText ? h('svg', { x: layout.paperWidth * .4, y: layout.height - 18, width: layout.paperWidth * .6 - 7, height: 14, overflow: 'hidden' }, h('text', { x: layout.paperWidth * .6 - 7, y: 11, textAnchor: 'end', fontFamily: 'sans-serif', fontSize: 11, fill: notePaint(theme).text, opacity: .6 }, author)) : null)
}
