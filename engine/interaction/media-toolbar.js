import { cropPresetOf } from '../commands/crop-image.js'
import { isGeneratedHtmlEmbed } from '../generated-html.js'
import { getSlidesPages, isSlidesContainer } from '../slides-layout.js'

// What the toolbar over a chosen image, video, web page or film works on (#443): the one chosen with
// the select tool, while no text is being edited and the video's own controls are not in use (a double
// press takes them, as the old one's, which hides its toolbar until Esc). It says which kind it is
// ('image', 'video', 'web' or 'film': a page hiCanvas made, marked a film or not; or 'slides'), whether it may be
// changed (it and what holds it unlocked), whether an image is being cropped (with
// the proportions its frame has, by the crop's presets) or its description edited (with the
// description as it is being written), an image's or video's file for 下载原图, and whether a page's
// words are being edited in place (a double press or 编辑文本, which hands it the pointer and keys).
// A slide set is 'slides', with how many pages it holds (its 导出 has nothing to export without).
// Read where the toolbar is drawn, it follows the board.
export function describeMediaToolbar({ session, read, targets }) {
  const state = read(), ids = state.selectedIds
  if (state.toolId !== 'select' || ids.length !== 1 || state.textEditing || state.interactingVideoId === ids[0]) return null
  const shape = session.store.get(ids[0])
  if (isGeneratedHtmlEmbed(shape)) {
    const kind = shape.meta?.cowartFilm === true ? 'film' : 'web'
    return Object.freeze({ id: shape.id, kind, editable: targets.isSelectable(shape.id), cropping: false, aspect: null, alt: null, file: null,
      editing: state.interactingEmbedId === shape.id })
  }
  if (isSlidesContainer(shape)) {
    const children = targets.records.childIds(shape.id).map(id => session.store.get(id)).filter(Boolean)
    return Object.freeze({ id: shape.id, kind: 'slides', editable: targets.isSelectable(shape.id), cropping: false, aspect: null, alt: null, file: null,
      editing: false, pages: getSlidesPages(shape, children).length })
  }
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
