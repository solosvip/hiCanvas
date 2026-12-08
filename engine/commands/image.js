import { editableMedia } from './crop-image.js'
import { editError } from '../words.js'

// The description of a picture or a video (#443).
export function setImageAltText(store, { id, altText }) {
  const shape = editableMedia(store, id)
  if (typeof altText !== 'string' || altText.length > 10000) throw editError('alt.needText', [10000])
  store.put([{ ...shape, props: { ...shape.props, altText } }])
  return { shapeId: id }
}
