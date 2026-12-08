import { editError } from '../words.js'

const full = () => ({ topLeft: { x: 0, y: 0 }, bottomRight: { x: 1, y: 1 } })
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

export const editableImage = (store, id) => editableMedia(store, id, ['image'])

// A picture, or a video (its description, #443), that may be changed: it and what holds it unlocked.
export function editableMedia(store, id, kinds = ['image', 'video']) {
  const shape = store.get(id)
  if (!kinds.includes(shape?.type) || shape.typeName !== 'shape') throw editError(kinds.length > 1 ? 'crop.needMedia' : 'crop.needImage')
  for (let record = shape; record?.typeName === 'shape'; record = store.get(record.parentId)) {
    if (record.isLocked) throw editError(shape.type === 'video' ? 'crop.videoLocked' : 'crop.imageLocked')
  }
  return shape
}

export function imageCrop(shape) {
  const crop = shape.props.crop || full(), { topLeft: a, bottomRight: b } = crop
  if (![a?.x, a?.y, b?.x, b?.y].every(Number.isFinite) || a.x < 0 || a.y < 0 || b.x > 1 || b.y > 1 || b.x <= a.x || b.y <= a.y) throw editError('crop.outside')
  return { ...crop, topLeft: { ...a }, bottomRight: { ...b } }
}

export function imageSourceSize(shape) {
  const { topLeft: a, bottomRight: b } = imageCrop(shape)
  return { w: shape.props.w / (b.x - a.x), h: shape.props.h / (b.y - a.y) }
}

// The crop's zoom, 0 to 100, against how many times the picture is drawn over its fitted size, as the
// old one's (measured on it 2026-12-05): the frame takes 1 − ⅔·(zoom/100)^⅔ of the fitted picture,
// so the first steps go fastest and 100 is three times.
export const cropZoomScale = zoom => 1 / (1 - 2 / 3 * (zoom / 100) ** (2 / 3))
const cropZoomOf = scale => 100 * (1.5 * (1 - 1 / Math.max(1, scale))) ** 1.5

export function imageCropZoom(shape) {
  const size = imageSourceSize(shape), fitHeight = Math.max(shape.props.h, shape.props.w / (size.w / size.h))
  return clamp(cropZoomOf(size.h / fitHeight), 0, 100)
}

function fitCrop(shape, crop) {
  const before = imageCrop(shape), size = imageSourceSize(shape)
  const dx = (crop.topLeft.x - before.topLeft.x) * size.w, dy = (crop.topLeft.y - before.topLeft.y) * size.h
  const c = Math.cos(shape.rotation), s = Math.sin(shape.rotation)
  return { ...shape, x: shape.x + dx * c - dy * s, y: shape.y + dx * s + dy * c,
    props: { ...shape.props, w: size.w * (crop.bottomRight.x - crop.topLeft.x), h: size.h * (crop.bottomRight.y - crop.topLeft.y), crop } }
}

// The proportions 'aspect' crops to, in the order they are offered.
const ratios = Object.freeze({ square: 1, circle: 1, landscape: 4 / 3, portrait: 3 / 4, wide: 16 / 9 })
export const cropPresets = Object.freeze(['original', 'square', 'circle', 'landscape', 'portrait', 'wide'])
// Which of them the image's frame now has (circle when it is cut round), or none. Where the picture's
// own proportions are also one of the others, `fixed` (a proportion chosen and held while cropping)
// says which: the other, or the picture's own.
export function cropPresetOf(shape, fixed = false) {
  if (shape.props.crop?.isCircle) return 'circle'
  const size = imageSourceSize(shape), ratio = shape.props.w / shape.props.h
  const fits = cropPresets.filter(preset => preset !== 'circle' && Math.abs((preset === 'original' ? size.w / size.h : ratios[preset]) / ratio - 1) < 0.001)
  return (fixed ? fits.find(preset => preset !== 'original') : null) ?? fits[0] ?? null
}

export function cropImage(store, { id, operation, preset, crop: requested, delta, value }) {
  const shape = editableImage(store, id)
  let crop = full(), keepFrame = false
  if (operation === 'aspect') {
    const size = imageSourceSize(shape), ratio = preset === 'original' ? size.w / size.h : ratios[preset]
    if (!ratio) throw editError('crop.unknownRatio')
    const w = Math.min(size.w, size.h * ratio), height = Math.min(size.h, size.w / ratio)
    crop = { topLeft: { x: (size.w - w) / size.w / 2, y: (size.h - height) / size.h / 2 }, bottomRight: { x: (size.w + w) / size.w / 2, y: (size.h + height) / size.h / 2 }, ...(preset !== 'original' && { isCircle: preset === 'circle' }) }
  } else if (operation === 'set') {
    crop = imageCrop({ ...shape, props: { ...shape.props, crop: requested } })
  } else if (operation === 'move' || operation === 'zoom') {
    const before = imageCrop(shape), size = imageSourceSize(shape)
    let w = before.bottomRight.x - before.topLeft.x, height = before.bottomRight.y - before.topLeft.y
    let x = before.topLeft.x, y = before.topLeft.y
    if (operation === 'move') {
      if (![delta?.x, delta?.y].every(Number.isFinite)) throw editError('crop.badMove')
      x -= delta.x / size.w; y -= delta.y / size.h
    } else {
      if (!Number.isFinite(value) || value < 0 || value > 100) throw editError('crop.zoomRange')
      const ratio = size.w / size.h, fitHeight = Math.max(shape.props.h, shape.props.w / ratio), scale = cropZoomScale(value)
      w = shape.props.w / (fitHeight * ratio * scale); height = shape.props.h / (fitHeight * scale)
      x += (before.bottomRight.x - before.topLeft.x - w) / 2
      y += (before.bottomRight.y - before.topLeft.y - height) / 2
    }
    x = clamp(x, 0, 1 - w); y = clamp(y, 0, 1 - height)
    crop = { ...before, topLeft: { x, y }, bottomRight: { x: x + w, y: y + height } }
    keepFrame = true
  } else if (operation !== 'reset') throw editError('crop.unknown')
  store.put([keepFrame ? { ...shape, props: { ...shape.props, crop } } : fitCrop(shape, crop)])
  return { shapeId: id }
}
