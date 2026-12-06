// What the panel under a chosen AI frame works on (#447): the one AI image frame ('image') or AI web
// page frame ('page') chosen alone, as the old app shows its panel: whatever is being done to it
// (dragged, it follows; locked, it stays) and with whichever tool. Its id and kind, its own width and
// height (the prompt names them), its box on the board (`bounds`, turned by `rotation` about its top
// left corner) and what the board says of its generation (the local service writes it), and whether one
// is under way. Film and slide frames come with their panels (#447).
export function describeGenerationPanel({ session, read, selection }) {
  const ids = read().selectedIds
  if (ids.length !== 1) return null
  const shape = session.store.get(ids[0])
  const kind = shape?.type !== 'frame' ? null : shape.meta?.cowartAiImageHolder === true ? 'image'
    : shape.meta?.cowartAiDraftHolder === true && shape.meta.cowartAiFilmHolder !== true ? 'page' : null
  if (!kind) return null
  const frame = selection.get(ids)
  if (!frame) return null
  const status = shape.meta.hicanvasGeneration?.status
  return Object.freeze({
    id: shape.id, kind, w: shape.props.w, h: shape.props.h,
    bounds: Object.freeze({ x: frame.x, y: frame.y, w: frame.w, h: frame.h }), rotation: frame.rotation,
    generation: typeof status === 'string' ? status : null, generating: underWay.has(status),
  })
}

// While the board says one of these, the frame's generation is under way: its panel cannot send.
const underWay = new Set(['queued', 'running', 'pending', 'working', 'waiting'])
