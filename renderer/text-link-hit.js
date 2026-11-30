import { getShapeTextLayout } from './text-editing-layout.js'
import { linePieces } from './text-pieces.js'

const known = new WeakMap()
function hasLink(node) {
  if (!node || typeof node !== 'object') return false
  if (!known.has(node)) known.set(node, Boolean(node.marks?.some(mark => mark.type === 'link')) || Boolean(node.content?.some(hasLink)))
  return known.get(node)
}

// Address of the link painted at a point given in the shape's own coordinates,
// or null. Links are as tall as their line.
export function getTextLinkAt(shape, point, context) {
  if (!hasLink(shape?.props?.richText)) return null
  const layout = getShapeTextLayout(shape, context)
  if (!layout?.lines) return null
  // Labels of geometric shapes are laid out from their own corner, the others
  // in the shape's coordinates before its scale.
  const scale = layout.scale || 1, from = shape.type === 'geo' ? layout : { x: 0, y: 0 }
  const x = point.x / scale - from.x, y = point.y / scale - from.y
  for (const line of layout.lines) {
    if (y < line.top || y >= line.top + line.height || !line.runs.some(run => run.link !== undefined)) continue
    for (const group of linePieces(line, layout.font)) for (const piece of group.pieces) {
      const left = line.left + piece.left
      if (piece.run.link !== undefined && x >= left && x < left + piece.width) return piece.run.link
    }
  }
  return null
}
