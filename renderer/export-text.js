import { createElement as h } from 'react'
import { moveLines, textLayout } from './text.js'
import { noteLayout } from './note-layout.js'
import { geoLabelLayout } from './geo-label.js'
import { svgLines } from './text-svg.js'
import { colorPaint, noteLabelPaint, NOTE_PAINT } from './palette.js'

export function exportText(shape, records) {
  const p = shape.props
  if (shape.type === 'text') {
    const layout = textLayout(p)
    return h('g', { fill: colorPaint(p).text, transform: `scale(${layout.scale})` }, svgLines(layout.lines, p.font || 'sans', colorPaint(p).text))
  }
  if (shape.type === 'geo') {
    const layout = geoLabelLayout(p), paint = colorPaint({ color: p.labelColor || p.color }).text
    return h('g', { fill: paint }, svgLines(moveLines(layout.lines, layout.x, layout.y), p.font || 'sans', paint))
  }
  const layout = noteLayout(p), name = records[`user:${p.textFirstEditedBy}`]?.name || ''
  const author = name.trim().split(/\s+/u)[0], hasText = layout.lines.some(line => line.text.trim())
  return h('g', { transform: `scale(${layout.scale})`, fill: noteLabelPaint(p) },
    svgLines(layout.lines, p.font || 'draw', noteLabelPaint(p)),
    author && hasText ? h('svg', { x: layout.paperWidth * .4, y: layout.height - 18, width: layout.paperWidth * .6 - 7, height: 14, overflow: 'hidden' }, h('text', { x: layout.paperWidth * .6 - 7, y: 11, textAnchor: 'end', fontFamily: 'sans-serif', fontSize: 11, fill: NOTE_PAINT.text, opacity: .6 }, author)) : null)
}
