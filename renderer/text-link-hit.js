import { getShapeTextLayout } from './text-editing-layout.js'
import { linePieces } from './text-pieces.js'
import { pointOnWords } from './bounds.js'
import { richTextRuns } from './text-runs.js'

const known = new WeakMap()
function hasLink(node) {
  if (!node || typeof node !== 'object') return false
  if (!known.has(node)) known.set(node, Boolean(node.marks?.some(mark => mark.type === 'link')) || Boolean(node.content?.some(hasLink)))
  return known.get(node)
}

// Labels of geometric shapes are laid out from their own corner, the others in the
// shape's coordinates before its scale.
function within({ type }, { x, y, scale = 1 }, point) {
  const from = type === 'geo' ? { x, y } : { x: 0, y: 0 }
  return { x: point.x / scale - from.x, y: point.y / scale - from.y }
}

// Whether a point, in the shape's own coordinates, is on what is written: all of a
// text, in a label as far as its lines reach.
export function pointOnLines(shape, point, context) {
  if (!richTextRuns(shape.props.richText).text.trim()) return false
  if (shape.type === 'text') return pointOnWords(shape, point, context)
  const layout = getShapeTextLayout(shape, context), { lines } = layout, { x, y } = within(shape, layout, point)
  return y >= lines[0].top && y <= lines.at(-1).top + lines.at(-1).height && lines.some(line => x >= line.left) && lines.some(line => x <= line.left + line.width)
}

// Address of the link painted at a point given in the shape's own coordinates,
// or null. Links are as tall as their line.
export function getTextLinkAt(shape, point, context) {
  if (!hasLink(shape?.props?.richText)) return null
  const layout = getShapeTextLayout(shape, context)
  if (!layout?.lines) return null
  const { x, y } = within(shape, layout, point)
  for (const line of layout.lines) {
    if (y < line.top || y >= line.top + line.height || !line.runs.some(run => run.link !== undefined)) continue
    for (const group of linePieces(line, layout.font)) for (const piece of group.pieces) {
      const left = line.left + piece.left
      if (piece.run.link !== undefined && x >= left && x < left + piece.width) return piece.run.link
    }
  }
  return null
}
