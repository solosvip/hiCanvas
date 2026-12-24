import { getSlidesPages, isSlidesContainer } from '../slides-layout.js'

// What the panel under a chosen AI frame works on (#447): the one AI image frame ('image'), AI web page
// frame ('page'), AI film frame ('film') or AI slide set with no pages yet ('slides') chosen alone, as
// the old app shows its panel: whatever is
// being done to it (dragged, it follows; locked, it stays) and with whichever tool. Its id and kind, its
// own width and height (the prompt names them), its box on the board (`bounds`, turned by `rotation`
// about its top left corner) and what the board says of its generation (the local service writes it),
// and whether one is under way; a film frame's style and length too (`film`), as the old one reads them
// (src/filmConfig.js): a style it does not know is the first, a length it cannot read 15 seconds, one
// out of range brought into 1 to 120. `filled` where a page or film made before is in the frame. A slide set's panel
// goes once it has a page.
export function describeGenerationPanel({ session, read, selection, targets }) {
  const ids = read().selectedIds
  if (ids.length !== 1) return null
  const shape = session.store.get(ids[0])
  const kind = kindOf(shape)
  if (!kind || kind === 'slides' && hasPages(session, targets, shape)) return null
  const frame = selection.get(ids)
  if (!frame) return null
  const status = shape.meta.hicanvasGeneration?.status
  return Object.freeze({
    id: shape.id, kind, w: shape.props.w, h: shape.props.h,
    bounds: Object.freeze({ x: frame.x, y: frame.y, w: frame.w, h: frame.h }), rotation: frame.rotation,
    generation: typeof status === 'string' ? status : null, generating: underWay.has(status),
    ...(kind === 'film' && { film: Object.freeze(filmOptions(shape.meta)) }),
    ...(targets.records.childIds(shape.id).some(id => isMade(session.store.get(id))) && { filled: true }),
  })
}

// The AI frames whose generation is under way, for a look of its own over each (#963): its id and kind, its
// name, what the board says of it, its box, turned by `rotation` about its top left corner, and the boxes of
// what is drawn over it (`over`), in it or not, which its look is to leave free: all but what was made before.
export function describeBeingMade({ session, selection, targets }, frames) {
  return Object.freeze(frames.flatMap(shape => {
    const status = shape.meta.hicanvasGeneration?.status, kind = underWay.has(status) && kindOf(shape), box = kind && selection.get([shape.id])
    return box ? [Object.freeze({
      id: shape.id, kind, name: shape.props.name, status, bounds: Object.freeze({ x: box.x, y: box.y, w: box.w, h: box.h }), rotation: box.rotation,
      over: Object.freeze(targets.over(shape.id, id => !isMade(session.store.get(id)))),
    })] : []
  }))
}

// Whether what was being made there has come: its frame says so, or a picture or page of its size stands
// where it stood. A frame that failed, was stopped or was taken away says no.
export function hasCome({ session, selection, targets }, { id, bounds }) {
  const frame = session.store.get(id)
  if (frame) return arrived.has(frame.meta.hicanvasGeneration?.status)
  const near = (a, b) => Math.abs(a - b) < 1
  return targets.candidates(bounds).some(found => {
    if (!['image', 'embed'].includes(session.store.get(found)?.type)) return false
    const box = selection.get([found])
    return ['x', 'y', 'w', 'h'].every(key => near(box[key], bounds[key]))
  })
}

// A film frame's style or length changed from its panel (`{ id, style }` or `{ id, duration }`), one step
// to undo, as the old one: a length is rounded and brought into 1 to 120 (one it cannot read is left as
// it was). A frame that is not a film frame, is locked or gone, or already says so, is left be; what the
// service will not take is said, not thrown. Resolves to whether it was written.
export function setFilmOptions({ session, report }, { id, style, duration }) {
  const shape = session.store.get(id)
  if (kindOf(shape) !== 'film' || shape.isLocked) return Promise.resolve(false)
  const number = Number(duration)
  const next = style !== undefined ? (filmStyles.includes(style) ? { cowartFilmStyle: style } : null)
    : Number.isFinite(number) && number > 0 ? { cowartFilmDuration: Math.min(120, Math.max(1, Math.round(number))) } : null
  if (!next || Object.entries(next).every(([key, value]) => shape.meta[key] === value)) return Promise.resolve(false)
  return session.commitCommands([{ type: 'update', id, changes: { meta: next } }]).then(() => true, error => { report(error); return false })
}

function kindOf(shape) {
  if (shape?.type !== 'frame') return null
  if (shape.meta?.cowartAiImageHolder === true) return 'image'
  if (isSlidesContainer(shape)) return 'slides'
  if (shape.meta?.cowartAiDraftHolder !== true) return null
  return shape.meta.cowartAiFilmHolder === true ? 'film' : 'page'
}

// A web page or film: what was made for the frame it is in, and gives way to the next one made for it.
const isMade = shape => shape?.type === 'embed'

const hasPages = (session, targets, shape) =>
  getSlidesPages(shape, targets.records.childIds(shape.id).map(id => session.store.get(id)).filter(Boolean)).length > 0

// The old one's film styles, in its order (src/filmConfig.js FILM_STYLES), and how it reads them.
const filmStyles = Object.freeze(['product-launch', 'kinetic-type', 'abstract-physics', 'editorial-story', 'data-flow'])
function filmOptions(meta) {
  const length = Number(meta.cowartFilmDuration)
  return {
    style: filmStyles.includes(meta.cowartFilmStyle) ? meta.cowartFilmStyle : filmStyles[0],
    duration: Number.isFinite(length) && length > 0 ? Math.min(120, Math.max(1, length)) : 15,
  }
}

// While the board says one of these, the frame's generation is under way: its panel cannot send.
const underWay = new Set(['queued', 'running', 'pending', 'working', 'waiting'])
// What it says once what was asked for is there.
const arrived = new Set(['succeeded', 'completed'])
