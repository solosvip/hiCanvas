import { layoutText, moveLines, placeLines } from './text.js'
import { richTextRuns } from './text-runs.js'

// Native old editor, 2026-11-26: s/m/l/xl = 18/22/26/32, line-height
// 1.35 rounded down to 1/64px, ~16-unit inset; all nine alignments observed.
export function geoLabelLayout(props) {
  const scale = props.scale || 1, padding = 16 * scale
  const size = ({ s: 18, m: 22, l: 26, xl: 32 }[props.size] || 22) * scale
  const content = richTextRuns(props.richText), font = props.font || 'sans', align = props.align || 'middle'
  const layout = layoutText(content.text, { font, size, width: Math.max(1, props.w - padding * 2), runs: content.runs, blocks: content.blocks, unit: scale, roundLine: true })
  const height = props.h + Math.max(0, props.growY || 0), h = layout.h
  const y = props.verticalAlign === 'start' ? padding : props.verticalAlign === 'end' ? height - padding - h : (height - h) / 2
  const placed = placeLines(layout, { left: padding, right: props.w - padding, align, fit: true })
  const x = Math.min(...placed.map(line => line.left - line.indent)), w = Math.max(1, ...placed.map(line => line.left - x + line.alignWidth))
  return { ...layout, lines: moveLines(placed, -x, 0), x, y, w, h, font, scale: 1, align, padding, unsupported: content.unsupported }
}
