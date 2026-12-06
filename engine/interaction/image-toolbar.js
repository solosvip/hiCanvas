import { cropPresetOf } from '../commands/crop-image.js'

// What the toolbar over a chosen image works on (#443): the one image chosen with the select tool,
// while no text is being edited. It says whether the image may be changed (it and what holds it
// unlocked), whether it is being cropped (with the proportions its frame has, by the crop's presets) or
// its description edited (with the description as it is being written), and the picture's file for
// 下载原图. Read where the toolbar is drawn, it follows the board.
export function describeImageToolbar({ session, read, targets }) {
  const state = read(), ids = state.selectedIds
  if (state.toolId !== 'select' || ids.length !== 1 || state.textEditing) return null
  const shape = session.store.get(ids[0])
  if (shape?.type !== 'image') return null
  const asset = shape.props.assetId ? session.store.get(shape.props.assetId) : null
  return Object.freeze({
    id: shape.id,
    editable: targets.isSelectable(shape.id),
    cropping: state.croppingId === shape.id,
    aspect: state.croppingId === shape.id ? cropPresetOf(shape, state.cropAspectRatio != null) : null,
    alt: state.imageAltEditing?.id === shape.id ? state.imageAltEditing.text : null,
    file: asset?.props.src ? Object.freeze({ src: asset.props.src, name: asset.props.name || '', mimeType: asset.props.mimeType || '' }) : null,
  })
}
