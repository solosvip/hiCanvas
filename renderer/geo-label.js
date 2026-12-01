import { layoutText, moveLines, placeLines, stackedHeight } from './text.js'
import { richTextRuns } from './text-runs.js'

// Native old editor, 2026-11-26: s/m/l/xl = 18/22/26/32, line-height
// 1.35 rounded down to 1/64px, ~16-unit inset; all nine alignments observed.
const labelSize = props => ({ s: 18, m: 22, l: 26, xl: 32 }[props.size] || 22) * (props.scale || 1)
const labelPadding = props => 16 * (props.scale || 1)
export function geoLabelLayout(props) {
  const scale = props.scale || 1, padding = labelPadding(props), size = labelSize(props)
  const content = richTextRuns(props.richText), font = props.font || 'sans', align = props.align || 'middle'
  const layout = layoutText(content.text, { font, size, width: Math.max(1, props.w - padding * 2), runs: content.runs, blocks: content.blocks, unit: scale, roundLine: true })
  const height = props.h + Math.max(0, props.growY || 0), h = layout.h
  const y = props.verticalAlign === 'start' ? padding : props.verticalAlign === 'end' ? height - padding - h : (height - h) / 2
  const placed = placeLines(layout, { left: padding, right: props.w - padding, align, fit: true })
  const x = Math.min(...placed.map(line => line.left - line.indent)), w = Math.max(1, ...placed.map(line => line.left - x + line.alignWidth))
  return { ...layout, lines: moveLines(placed, -x, 0), x, y, w, h, font, scale: 1, align, padding, unsupported: content.unsupported }
}

// Isolated legacy, 2026-11-30 (H07, H11), label by label: the box a pointer is on
// is the text with its inset, at least 100 wide and one line high but neither more
// than half of the shape, and no larger than the shape. Without text it has the
// least size.
const hasText = props => richTextRuns(props.richText).text.trim() !== ''
export function geoLabelBox(props) {
  const height = props.h + Math.max(0, props.growY || 0), inset = labelPadding(props) * 2, size = hasText(props) && geoLabelLayout(props)
  const w = Math.min(props.w, Math.max(size ? size.w + inset : 0, Math.min(100 * (props.scale || 1), props.w / 2)))
  const h = Math.min(height, Math.max(size ? size.h + inset : 0, Math.min(stackedHeight(labelSize(props)) + inset, height / 2)))
  const place = (align, room) => align === 'start' ? 0 : align === 'end' ? room : room / 2
  return { x: place(props.align, props.w - w), y: place(props.verticalAlign, height - h), w, h }
}

export function pointOnGeoLabel(props, { x, y }, margin = 0) {
  const box = geoLabelBox(props)
  return x >= box.x - margin && y >= box.y - margin && x <= box.x + box.w + margin && y <= box.y + box.h + margin
}

// Only written text is in the way of the pointer; the empty place for it is not.
export function pointOnGeoText(props, point) {
  return point.x >= 0 && point.y >= 0 && point.x <= props.w && point.y <= props.h + Math.max(0, props.growY || 0) && hasText(props) && pointOnGeoLabel(props, point)
}
