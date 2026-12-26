import { getTargetShapes } from '../shape-targets.js'
import { editError } from '../words.js'

const keptOpacity = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1 ? value : 1

// Hiding remembers what showed before: opacity 0, the old opacity in meta.hicanvasOpacity (#979).
// Showing puts it back (1 when none was kept) and clears that meta key.
export function setShapesHidden(store, { ids, hidden }) {
  if (typeof hidden !== 'boolean') throw editError('layer.hidden')
  const shapes = getTargetShapes(store, ids), changed = []
  for (const shape of shapes) {
    const meta = { ...shape.meta }
    let opacity = shape.opacity ?? 1
    if (hidden) {
      if (opacity === 0) continue
      meta.hicanvasOpacity = opacity
      opacity = 0
    } else {
      if (opacity !== 0 && !Object.hasOwn(shape.meta || {}, 'hicanvasOpacity')) continue
      opacity = keptOpacity(meta.hicanvasOpacity)
      delete meta.hicanvasOpacity
    }
    store.put([{ ...shape, opacity, meta }])
    changed.push(shape.id)
  }
  return { shapeIds: changed }
}
