import { fontMetrics, lineBaseline, measureText, textEngine } from './text-measure.js'
import { wrapText } from './text-wrap.js'
import { HEADING_MARGIN, HEADING_SCALE, lineTextRuns, richTextRuns, runFace, sameMetrics, splitByDirection } from './text-runs.js'
import { bidiLevels, hasRightToLeft, visualOrder } from './text-bidi.js'
import { renderFault } from './words.js'

const cached = new WeakMap()
const layoutKeys = ['size', 'scale', 'autoSize', 'w', 'font', 'richText', 'textAlign']
export const plainText = node => richTextRuns(node).text
export const LINE_HEIGHT = 1.35
// Chromium stacks lines in whole 1/64 px, so that is where they are painted.
export const stackedHeight = size => Math.floor(size * LINE_HEIGHT * 64) / 64
// Legacy lists are indented by 2.25 digits plus the digits of the item count. A
// digit is 0.68em wide in the hand-drawn font and 0.6em in the others.
export const listDigit = font => font === 'draw' ? 0.68 : 0.6
export const listIndent = (digits, digitWidth) => (digits + 2.25) * digitWidth

// Width of formatted text. Runs that differ only in colour or decoration are
// shaped together, so kerning crosses them exactly as it does in the browser.
export function measureRuns(runs, { size, font = 'sans', weight, style }, offset = 0, unknown) {
  let width = 0
  for (let i = 0; i < runs.length;) {
    let text = runs[i].text, next = i + 1
    while (next < runs.length && sameMetrics(runs[i], runs[next])) text += runs[next++].text
    const result = measureText(text, { ...runFace(runs[i], font), size, offset: offset + width, base: { font, weight, style } })
    width += result.width; result.unknown.forEach(c => unknown?.add(c))
    i = next
  }
  return width
}

// Outside list markers stand by the baseline of the item's first line, sized from
// the list font's ascent. Chromium takes its whole-pixel ascent and keeps to whole
// pixels; WebKit takes it as it is, half of it above the baseline, and sets the mark
// off the text by two thirds of the rounded ascent and 7 px (32 samples, #709).
// Number markers have a line box of their own and digits of equal width.
function placeMarker(marker, indents, line, size, font) {
  const left = indents.slice(0, marker.depth).reduce((sum, value) => sum + value, 0)
  const metrics = fontMetrics({ font, size }), baseline = line.top + line.baseline, { ascent } = metrics
  if (marker.kind === 'decimal') {
    const height = size * LINE_HEIGHT, width = measureText(`${marker.text} `, { font, size, tabular: true }).width
    return { kind: 'decimal', text: marker.text, x: left - width, top: baseline - lineBaseline(height, metrics), baseline: lineBaseline(height, metrics), width, height, size }
  }
  if (textEngine() === 'webkit') {
    return { kind: marker.kind, x: left - Math.floor(Math.round(ascent) * 2 / 3) - 7, top: baseline - ascent / 2, side: (ascent * 2 / 3 + 1) / 2 }
  }
  const third = Math.floor(ascent * 2 / 3), side = Math.floor((third + 1) / 2)
  return { kind: marker.kind, x: left - third - 7, top: baseline - ascent + Math.floor(3 * (ascent - third) / 2), side }
}

// All lengths are unscaled CSS pixels. Bounds apply shape scale exactly once.
// `unit` scales the fixed heading margins of labels whose size is already scaled.
export function layoutText(text, options = {}) {
  const { size = 24, width = Infinity, font = 'sans', unit = 1, roundLine = false } = options
  const { runs = [{ text, start: 0, end: text.length, weight: options.weight || 400, style: options.style || 'normal' }] } = options
  const { blocks = [{ start: 0, end: text.length, heading: 0, lists: [], markers: [], direction: 'ltr' }] } = options
  if (!(width > 0)) throw renderFault('text-layout', 'A layout width must be positive or Infinity.')
  const unknown = new Set(), lines = [], digit = listDigit(font) * size
  // Sizes are added up before multiplying, so equal lines stay bit-identical to
  // lines × size × 1.35 in Node and in the browser.
  let sizes = 0, stacked = 0, gaps = 0, margin = 0
  for (const block of blocks) {
    const lineSize = size * HEADING_SCALE[block.heading], height = stackedHeight(lineSize)
    const indents = block.lists.map(list => listIndent(list.digits, digit)), indent = indents.reduce((sum, value) => sum + value, 0)
    const available = Math.max(0.01, width - indent), value = text.slice(block.start, block.end)
    const weight = block.heading ? 700 : options.weight || 400
    // Nothing rests on the baseline of an empty line, so empty text needs no fonts.
    const baseline = value || block.markers.length ? lineBaseline(height, fontMetrics({ font, size: lineSize, weight, style: options.style })) : 0
    const levels = block.direction === 'rtl' || hasRightToLeft(value) ? bidiLevels(value, block.direction) : null
    const parts = levels ? splitByDirection(runs, value, levels, block.start) : runs
    const measure = (start, end, hyphenated) => ({ width: measureRuns(lineTextRuns(parts, start, end, hyphenated), { size: lineSize, font, weight, style: options.style }, 0, unknown) })
    gaps += Math.max(margin, block.heading ? HEADING_MARGIN.top * unit : 0)
    margin = block.heading ? HEADING_MARGIN.bottom * unit : 0
    wrapText(value, available, (start, end, hyphenated) => measure(start + block.start, end + block.start, hyphenated)).forEach((part, i) => {
      const start = part.start + block.start, end = part.end + block.start, trimmed = part.text.replace(/[ \t]+$/u, '')
      // Spaces at a soft wrap hang past the edge: they neither move an aligned
      // line nor count towards its width. Elsewhere only overflowing ones do.
      const hangs = trimmed.length < part.text.length && (part.wrapped || part.width > available)
      const inkEnd = hangs ? start + trimmed.length : end
      const line = { text: part.text, start, end, width: part.width, hyphenated: Boolean(part.hyphenated), wrapped: Boolean(part.wrapped), runs: lineTextRuns(parts, start, end, part.hyphenated),
        top: stacked + gaps, height, size: lineSize, weight, baseline, indent, inkEnd, alignWidth: hangs ? measure(start, inkEnd).width : part.width, direction: block.direction, list: block.lists.length > 0 }
      if (levels) line.order = visualOrder(value, levels, block.direction, start - block.start, inkEnd - block.start).map(run => ({ ...run, start: run.start + block.start, end: run.end + block.start }))
      if (!i && block.markers.length) line.markers = block.markers.map(marker => placeMarker(marker, indents, line, size, font))
      lines.push(line); sizes += lineSize; stacked += height
    })
  }
  return { lines, size, lineHeight: stackedHeight(size), w: Math.max(0, ...lines.map(line => line.indent + line.alignWidth)), h: (roundLine ? stacked : sizes * LINE_HEIGHT) + gaps + margin, unknown: [...unknown] }
}

// Puts every line between `left` and `right`. `fit` is for labels, whose text box
// shrinks to its natural width unless a line wrapped: lists start at the left of
// that box whatever the alignment, and right-to-left text ends at its right.
export function placeLines(layout, { left = 0, right, top = 0, align, fit = false }) {
  const side = align?.startsWith('middle') ? 'middle' : align?.startsWith('end') ? 'end' : 'start'
  // WebKit's page rounds the widths of a label and its lines up to 64ths of a unit, and
  // centres them down to 64ths: a picture of it starts where it does (#709).
  const inLayoutUnits = fit && textEngine() === 'webkit'
  const up = value => inLayoutUnits ? Math.ceil(value * 64 - 1e-6) / 64 : value, down = value => inLayoutUnits ? Math.floor(value * 64 + 1e-6) / 64 : value
  const box = fit && !layout.lines.some(line => line.wrapped) ? Math.min(right - left, up(layout.w)) : right - left
  const boxLeft = side === 'start' ? left : side === 'end' ? right - box : down((left + right - box) / 2)
  return layout.lines.map(line => {
    const towardsLeft = (side === 'end') === (line.direction === 'rtl')
    const x = line.list ? boxLeft + line.indent
      : side === 'middle' ? boxLeft + down((box - up(line.alignWidth)) / 2)
        : towardsLeft ? boxLeft : (side === 'end' ? right : boxLeft + box) - line.alignWidth
    return { ...line, left: x, top: top + line.top, ...(line.markers && { markers: line.markers.map(marker => ({ ...marker, x: boxLeft + marker.x, top: top + marker.top })) }) }
  })
}

export const moveLines = (lines, x, y) => lines.map(line => ({ ...line, left: line.left + x, top: line.top + y,
  ...(line.markers && { markers: line.markers.map(marker => ({ ...marker, x: marker.x + x, top: marker.top + y })) }) }))

export function textLayout(props) {
  const values = layoutKeys.map(key => props[key]), previous = cached.get(props)
  if (previous && values.every((value, i) => Object.is(value, previous.values[i]))) return previous.result
  const size = { s: 18, m: 24, l: 36, xl: 44 }[props.size] || 24
  const content = richTextRuns(props.richText), scale = props.scale || 1
  const width = props.autoSize ? Infinity : Math.max(1, props.w || 100)
  const layout = layoutText(content.text, { font: props.font || 'sans', size, width, runs: content.runs, blocks: content.blocks })
  const w = props.autoSize ? Math.max(1, layout.w) : width
  const result = { ...layout, lines: placeLines(layout, { right: w, align: props.textAlign }), scale, w: w * scale, h: layout.h * scale, unsupported: content.unsupported }
  cached.set(props, { values, result })
  return result
}
