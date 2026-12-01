import { layoutText, placeLines } from './text.js'
import { richTextRuns } from './text-runs.js'

const paperWidth = 200, padding = 16, textWidth = paperWidth - padding * 2
const cached = new WeakMap()
const layoutKeys = ['scale', 'size', 'fontSizeAdjustment', 'font', 'richText', 'growY', 'verticalAlign', 'align']

// Observed note geometry stays 200px wide with 16px padding. Only its shared
// text measurement/wrapping seam changes; line height retains 1/64px rounding.
export function noteLayout(props) {
  const values = layoutKeys.map(key => props[key]), previous = cached.get(props)
  if (previous && values.every((value, i) => Object.is(value, previous.values[i]))) return previous.result
  const scale = props.scale || 1
  const size = ({ s: 18, m: 22, l: 26, xl: 32 }[props.size] || 22) * (props.fontSizeAdjustment ?? 1)
  const font = props.font || 'draw', content = richTextRuns(props.richText)
  const layout = layoutText(content.text, { font, size, width: textWidth, runs: content.runs, blocks: content.blocks, roundLine: true })
  const height = Math.max(paperWidth + Math.max(0, props.growY || 0), layout.h + padding * 2)
  const top = props.verticalAlign === 'start' ? padding : props.verticalAlign === 'end' ? height - padding - layout.h : (height - layout.h) / 2
  const align = ['start', 'start-legacy', 'end', 'end-legacy'].includes(props.align) ? props.align : 'middle'
  const lines = placeLines(layout, { left: padding, right: paperWidth - padding, top, align, fit: true })
  const result = { w: paperWidth * scale, h: height * scale, paperWidth, padding, height, size, scale, lineHeight: layout.lineHeight, lines, textTop: top, wordsWidth: layout.w, textHeight: layout.h, align, unknown: layout.unknown, unsupported: content.unsupported }
  cached.set(props, { values, result })
  return result
}

// The place of the words on the paper. Isolated legacy, 2026-12-01 (J08): the text
// with its inset; where nothing is written yet one line, 100 wide.
export function pointOnNoteLabel(props, point) {
  const { scale, textTop, wordsWidth, textHeight, align } = noteLayout(props)
  const w = richTextRuns(props.richText).text.trim() ? wordsWidth + padding * 2 : paperWidth / 2
  const x = align.startsWith('start') ? 0 : align.startsWith('end') ? paperWidth - w : (paperWidth - w) / 2
  const top = textTop - padding, bottom = textTop + textHeight + padding
  return point.x >= x * scale && point.x <= (x + w) * scale && point.y >= top * scale && point.y <= bottom * scale
}
