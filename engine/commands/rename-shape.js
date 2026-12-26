import { getTargetShapes } from '../shape-targets.js'
import { editError } from '../words.js'

// A layer's own name (#979): a frame keeps it in props.name, anything else in meta.hicanvasName.
// An empty name is no name; names are stored trimmed.
export function renameShape(store, { id, name }) {
  if (typeof name !== 'string') throw editError('layer.name')
  const [shape] = getTargetShapes(store, [id])
  const next = name.trim()
  if (shape.type === 'frame') {
    if ((shape.props.name ?? '') === next) return { shapeId: shape.id }
    store.put([{ ...shape, props: { ...shape.props, name: next } }])
  } else {
    if ((shape.meta?.hicanvasName ?? '') === next) return { shapeId: shape.id }
    store.put([{ ...shape, meta: { ...shape.meta, hicanvasName: next } }])
  }
  return { shapeId: shape.id }
}
