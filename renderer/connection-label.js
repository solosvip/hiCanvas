import { layoutText, placeLines } from './text.js'
import { connectionWidth } from './connection-metrics.js'
import { richTextRuns } from './text-runs.js'

// The box of an arrow's label is this much larger all round than its lines: it
// is what gets outlined (shape-outline.js) and what a pointer is on.
const boxPadding = 4.25

// Same deterministic shaping as standalone text; no per-glyph ASCII estimates.
export function connectionLabel(props, path) {
  const { text, runs, blocks } = richTextRuns(props.richText)
  if (!text.trim()) return null
  // Legacy four-size mono labels measured 2026-11-25: 18/20/24/28px.
  const scale = props.scale || 1, size = ({ s: 18, m: 20, l: 24, xl: 28 }[props.size] || 20) * scale
  const layout = layoutText(text, { font: props.font || 'sans', size, runs, blocks, unit: scale })
  const { lineHeight, w, h } = layout
  // End-label sweeps (none/arrow/triangle/dot, every size) leave 24.25,
  // 27.25,30.25,60.25 units beyond half the label at capped ends. None/pipe
  // permit the label center at the terminal; short paths center the label.
  const width = connectionWidth(props), reserve = Math.max(20 * scale + 2 * width, 6 * width) + .25 * scale
  const limit = head => ['none', 'pipe', undefined].includes(head) ? 0 : w / 2 + reserve
  const min = limit(props.arrowheadStart), max = path.length - limit(props.arrowheadEnd)
  const position = Math.max(0, Math.min(1, props.labelPosition ?? .5)) * path.length
  const center = path.atDistance(min > max ? path.length / 2 : Math.max(min, Math.min(max, position)))
  const bounds = { x: center.x - w / 2, y: center.y - h / 2, w, h }
  const padding = boxPadding * scale, box = { x: bounds.x - padding, y: bounds.y - padding, w: w + padding * 2, h: h + padding * 2 }
  return { text, box, lines: placeLines(layout, { left: bounds.x, right: bounds.x + w, top: bounds.y, align: 'middle' }), size, lineHeight, font: props.font || 'sans', center, bounds }
}
