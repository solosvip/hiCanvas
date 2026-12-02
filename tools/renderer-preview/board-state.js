import { createConnectionContext, getShapeTextLayout } from '../../renderer/geometry.js'

/**
 * What a fixture's checks read off the board, one row per fixture flag. The
 * fixture is known before its session and its tools are, and a check may ask
 * in between: nothing is read until all three are there.
 */
export function readBoard(metadata, session, interaction, failure = null) {
  if (!metadata || !session || !interaction) return {}
  const state = interaction.state.get(), all = () => session.store.allRecords()
  const copies = (...types) => structuredClone(all().filter(record => types.includes(record.typeName)))
  return {
    selectedShapes: state.selectedIds.map(id => session.store.get(id)).filter(Boolean).map(selectedShape),
    ...(metadata.shapeLinksFixture && !failure && { linkRecords: copies('shape', 'asset'), links: structuredClone(interaction.getLinks()) }),
    ...(metadata.embedsFixture && { embedRecords: copies('shape', 'asset') }),
    ...(metadata.imageImportFixture && { imageRecords: copies('shape', 'asset') }),
    ...(metadata.connectionEditingFixture && { connectionRecords: copies('shape', 'binding') }),
    ...(metadata.noteEditingFixture && { noteRecords: copies('shape', 'user') }),
    ...(metadata.textEditingFixture && { ...textState(copies('shape')), textBindings: copies('binding') }),
    ...(metadata.videoFixture && metadata.videoGallery && { videoRecords: copies('shape', 'asset') }),
    ...(metadata.drawInput && { strokes: structuredClone(all().filter(record => ['draw', 'highlight'].includes(record.type))) }),
    ...(metadata.selectionActions && { actionShapes: copies('shape'), actions: interaction.getActions() }),
    ...(metadata.frameInteractionFixture && { frameRecords: copies('shape') }),
    ...(metadata.slidesFixture && { slidesRecords: structuredClone(all()), boardId: metadata.conversationId }),
    ...(metadata.eraserFixture && { erasingIds: [...state.erasingIds], eraser: state.eraser && structuredClone(state.eraser), eraserRecords: copies('shape') }),
    ...(metadata.pickFixture && { erasingIds: [...state.erasingIds] }),
    ...(metadata.laserFixture && { laserRecords: copies('shape'), laserDocument: structuredClone(all().sort((a, b) => a.id.localeCompare(b.id))) }),
    ...(metadata.focusFixture && { focusRecords: copies('shape') }),
  }
}

function selectedShape({ id, type, parentId, x, y, rotation, props, meta }) {
  return { id, type, parentId, x, y, rotation, w: props.w, h: props.h, props: structuredClone(props), meta: structuredClone(meta),
    ...(type === 'image' && { crop: structuredClone(props.crop), flipX: props.flipX, flipY: props.flipY, assetId: props.assetId }) }
}

function textState(shapes) {
  const context = createConnectionContext(shapes)
  return { textShapes: shapes, textLayouts: Object.fromEntries(shapes.filter(shape => shape.type !== 'frame').map(shape => [shape.id, getShapeTextLayout(shape, context)])) }
}
