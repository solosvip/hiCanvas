import { cropPresetOf } from '../commands/crop-image.js'

// What the toolbar over a chosen image or video works on (#443): the one image or video chosen with
// the select tool, while no text is being edited and the video's own controls are not in use (a double
// press takes them, as the old one's, which hides its toolbar until Esc). It says which kind it is,
// whether it may be changed (it and what holds it unlocked), whether an image is being cropped (with
// the proportions its frame has, by the crop's presets) or its description edited (with the
// description as it is being written), and its file for 下载原图. Read where the toolbar is drawn, it
// follows the board.
export function describeMediaToolbar({ session, read, targets }) {
  const state = read(), ids = state.selectedIds
  if (state.toolId !== 'select' || ids.length !== 1 || state.textEditing || state.interactingVideoId === ids[0]) return null
  const shape = session.store.get(ids[0])
  if (shape?.type !== 'image' && shape?.type !== 'video') return null
  const cropping = state.croppingId === shape.id
  return Object.freeze({
    id: shape.id,
    kind: shape.type,
    editable: targets.isSelectable(shape.id),
    cropping,
    aspect: cropping ? cropPresetOf(shape, state.cropAspectRatio != null) : null,
    alt: state.imageAltEditing?.id === shape.id ? state.imageAltEditing.text : null,
    file: mediaFile(session.store, shape),
  })
}

// A picture's or a video's own file, as the board keeps it (下载原图, #443, #506), or null: an image or
// video without one, or another shape.
export function mediaFile(store, shape) {
  if (shape?.type !== 'image' && shape?.type !== 'video') return null
  const asset = shape.props.assetId ? store.get(shape.props.assetId) : null
  return asset?.props.src ? Object.freeze({ src: asset.props.src, name: asset.props.name || '', mimeType: asset.props.mimeType || '' }) : null
}
