// Reading text the browser has laid out, for exports that redraw it as SVG letters.

// What a box inherits that changes how its letters are laid out.
export const INHERITED_TEXT = Object.freeze(['--font-body-md', 'letter-spacing', 'word-spacing', 'text-spacing-trim', 'text-autospace', 'word-break',
  'line-break', 'font-style', 'font-kerning', 'font-feature-settings', 'font-variant', 'text-align', 'text-transform', 'direction'])

const graphemes = text => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)]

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
  return lines
}
