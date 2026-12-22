// Reading text the browser has laid out, for exports that redraw it as SVG letters.
import { textEngine } from './text-measure.js'

// What a box inherits that changes how its letters are laid out.
export const INHERITED_TEXT = Object.freeze(['--font-card', 'letter-spacing', 'word-spacing', 'text-spacing-trim', 'text-autospace', 'word-break',
  'line-break', 'font-style', 'font-kerning', 'font-feature-settings', 'font-variant', 'text-align', 'text-transform', 'direction'])

const graphemes = text => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)]

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

// WebKit's ranges stand on whole pixels. In a line that reads left to right, the box
// says where it begins and the canvas where each letter ends (#709): such a line is
// marked `exact`.
function exactly(lines, node, doc) {
  const box = node.parentElement, style = doc.defaultView.getComputedStyle(box)
  const spaced = !['normal', '0px'].includes(style.letterSpacing) || !['normal', '0px'].includes(style.wordSpacing)
  if (spaced || style.direction === 'rtl' || !['left', 'start'].includes(style.textAlign)) return
  const context = doc.createElement('canvas').getContext('2d')
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  const edge = box.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
  for (const line of lines) {
    if (line.letters.some(letter => RIGHT_TO_LEFT.test(letter.text))) continue
    if (Math.abs(edge - line.left) < 1) line.left = edge
    let text = ''
    for (const letter of line.letters) letter.right = line.left + context.measureText(text += letter.text).width
    line.exact = true
  }
}

// The lines the browser broke the text of `node` into, where each begins, and how
// far each letter reaches. Spaces it collapsed have no width and are left out.
export function brokenLines(node, doc) {
  const range = doc.createRange(), lines = []
  for (const { segment, index } of graphemes(node.data)) {
    range.setStart(node, index); range.setEnd(node, index + segment.length)
    const rect = range.getClientRects()[0]
    if (!rect?.width) continue
    let line = lines.at(-1)
    if (!line || rect.top > line.top + 1) lines.push(line = { top: rect.top, left: rect.left, letters: [] })
    line.left = Math.min(line.left, rect.left)
    line.letters.push({ text: /\s/u.test(segment) ? ' ' : segment, right: rect.right })
  }
  if (textEngine() === 'webkit') exactly(lines, node, doc)
  return lines
}
