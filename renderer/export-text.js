import { createElement as h } from 'react'
import { moveLines, textLayout } from './text.js'
import { noteLayout } from './note-layout.js'
import { geoLabelLayout } from './geo-label.js'
import { svgLines } from './text-svg.js'
import { colorPaint, noteLabelPaint, notePaint } from './palette.js'

export function exportText(shape, records, theme) {
  const p = shape.props
  if (shape.type === 'text') {
    const layout = textLayout(p), paint = colorPaint(p, theme).text
    return h('g', { fill: paint, transform: `scale(${layout.scale})` }, svgLines(layout.lines, p.font || 'sans', paint, theme))
  }
  if (shape.type === 'geo') {
    const layout = geoLabelLayout(p), paint = colorPaint({ color: p.labelColor || p.color }, theme).text
    return h('g', { fill: paint }, svgLines(moveLines(layout.lines, layout.x, layout.y), p.font || 'sans', paint, theme))
  }
  const layout = noteLayout(p), name = records[`user:${p.textFirstEditedBy}`]?.name || ''
  const author = name.trim().split(/\s+/u)[0], paint = noteLabelPaint(p, theme), hasText = layout.lines.some(line => line.text.trim())
  return h('g', { transform: `scale(${layout.scale})`, fill: paint },
    svgLines(layout.lines, p.font || 'draw', paint, theme),
    author && hasText ? h('svg', { x: layout.paperWidth * .4, y: layout.height - 18, width: layout.paperWidth * .6 - 7, height: 14, overflow: 'hidden' }, h('text', { x: layout.paperWidth * .6 - 7, y: 11, textAnchor: 'end', fontFamily: 'sans-serif', fontSize: 11, fill: notePaint(theme).text, opacity: .6 }, author)) : null)
}
