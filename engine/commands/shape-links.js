import { supportsShapeLink, checkedShapeLink } from '../shape-links.js'
import { unlockedShapes } from '../container-geometry.js'
import { editError } from '../words.js'

export function setShapeLink(store, { id, url }) {
  const shape = store.get(id)
  if (!supportsShapeLink(shape)) throw editError('link.unsupported')
  if (!unlockedShapes(store, [shape]).length) throw editError('link.locked')
  const next = checkedShapeLink(url)
  // Keep the stored spelling when the destination is semantically unchanged.
  // Invalid historical values can still be repaired or explicitly cleared.
  let previous
  try { previous = checkedShapeLink(shape.props.url) } catch { previous = null }
  if (next !== previous) store.put([{ ...shape, props: { ...shape.props, url: next } }])
  return { shapeId: id }
}
