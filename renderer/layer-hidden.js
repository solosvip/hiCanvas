// Hidden from the layer list (#979): opacity 0 with the old opacity kept beside it. What is only
// transparent, without that mark, is drawn and exported as it always was.
export const isHiddenLayer = shape => shape?.opacity === 0 && Object.hasOwn(shape.meta || {}, 'hicanvasOpacity')

// Whether the shape or something it is in was hidden from the layer list.
export function inHiddenLayer(records, shape) {
  const seen = new Set()
  for (let record = shape; record?.typeName === 'shape' && !seen.has(record.id); record = records[record.parentId]) {
    if (isHiddenLayer(record)) return true
    seen.add(record.id)
  }
  return false
}
