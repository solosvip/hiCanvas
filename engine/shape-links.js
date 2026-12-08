import { normalizeHttpUrl } from '../model/index.js'
import { editError } from './words.js'

// These URLs are annotations. Bookmark and embed URLs are content addresses.
export const supportsShapeLink = shape => shape?.typeName === 'shape' && ['geo', 'note', 'image', 'video'].includes(shape.type)

export function checkedShapeLink(value) {
  if (typeof value !== 'string') throw editError('link.needText')
  if (!value.trim()) return ''
  const url = normalizeHttpUrl(value)
  if (!url) throw editError('link.badUrl')
  return url
}
