import { getIndicesBetween } from '@tldraw/utils'
import { getShapeAncestors } from './shape-coordinates.js'

// New places in the stack for those of `targets` among `siblings`, all of one parent, given in the order wanted from the
// bottom up: only what does not fit where it stands is changed, the others keep their index.
export function assignIndices(siblings, targets) {
  const updates = []
  for (let i = 0; i < siblings.length; i++) {
    if (!targets.has(siblings[i].id)) continue
    const start = i
    while (i + 1 < siblings.length && targets.has(siblings[i + 1].id)) i++
    const block = siblings.slice(start, i + 1)
    const below = siblings[start - 1]?.index
    const above = siblings[i + 1]?.index
    const fits = block.every((shape, offset) => (!below || shape.index > below) && (!above || shape.index < above)
      && (!offset || shape.index > block[offset - 1].index))
    if (fits) continue
    const indices = getIndicesBetween(below, above, block.length)
    for (const [offset, shape] of block.entries()) {
      if (shape.index !== indices[offset]) updates.push({ ...shape, index: indices[offset] })
    }
  }
  return updates
}

// The shapes in the order they lie on the board, the lowest first, whatever each is in. `records` holds them and what they are in.
export function inLayerOrder(records, shapes) {
  const paths = new Map(shapes.map(shape => [shape.id, [shape, ...getShapeAncestors(records, shape.parentId)].reverse()]))
  return [...shapes].sort((a, b) => {
    const left = paths.get(a.id), right = paths.get(b.id)
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      if (left[i].id === right[i].id) continue
      return left[i].index < right[i].index ? -1 : left[i].index > right[i].index ? 1 : left[i].id.localeCompare(right[i].id)
    }
    return left.length - right.length
  })
}
