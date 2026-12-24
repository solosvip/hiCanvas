import { computed } from '@tldraw/state'
import { describeBeingMade, describeGenerationPanel, hasCome, setFilmOptions } from './generation-panel.js'
import { describeMediaToolbar } from './media-toolbar.js'
import { describeSlidesShow } from './slides-show.js'
import { isSlidesContainer } from '../slides-layout.js'

const nothing = Object.freeze([])

// Whether a shape has words written in it.
const written = shape => Boolean(shape?.props.richText?.content?.some(block => block.content?.length))

// Each chosen shape's kind (a slide set's being 'slides'), whether it has words, and whether it may be
// changed, it and what holds it unlocked. Null where there is none.
function describeChosen({ session, targets }, ids) {
  if (!ids?.length) return null
  return Object.freeze(ids.map(id => {
    const shape = session.store.get(id)
    const type = isSlidesContainer(shape) ? 'slides' : shape?.type ?? null
    return Object.freeze({ id, type, written: written(shape), editable: targets.isSelectable(id) })
  }))
}

// The interaction's readers of what is chosen: what stands over it, under it and in the slides' show,
// and the one change the panel under a film frame makes. `open` throws once the interaction is closed.
export function chosenReaders(context, open) {
  // What is chosen under the select tool while no text is being written. A toolbar over it asks at
  // every step of the board: it is described again only when it or the board's content has changed,
  // not while the board is moved about.
  const ids = computed('chosen ids', () => {
    const { selectedIds, toolId, textEditing } = context.read()
    return toolId === 'select' && !textEditing ? selectedIds : null
  })
  const chosen = computed('chosen', () => {
    context.session.store.history.get()
    return describeChosen(context, ids.get())
  })
  // Where what is chosen stands, when it is locked: nothing takes hold of it, so it has no box of its
  // own for a toolbar to stand on.
  const locked = computed('locked frame', () => {
    context.session.store.history.get()
    const { selectionLocked, selectionRotation } = context.read(), list = ids.get()
    const frame = selectionLocked && list?.length ? context.selection.get(list, selectionRotation) : null
    return frame && Object.freeze({ bounds: Object.freeze({ x: frame.x, y: frame.y, w: frame.w, h: frame.h }), rotation: frame.rotation })
  })
  // The frames being filled: looked for again only when a frame has changed, and where they stand only
  // while there are some.
  const frames = context.session.store.query.records('shape', () => ({ type: { eq: 'frame' } }), 'frames being filled')
  const making = computed('being made', () => {
    const busy = frames.get().filter(shape => shape.meta.hicanvasGeneration)
    if (!busy.length) return nothing
    context.session.store.history.get()
    return describeBeingMade(context, busy)
  })
  return {
    // Each chosen thing's kind, for a toolbar over them (#948).
    getChosen() { open(); return chosen.get() },
    getLockedFrame() { open(); return locked.get() },
    getMediaToolbar() { open(); return describeMediaToolbar(context) },
    getGenerationPanel() { open(); return describeGenerationPanel(context) },
    // The AI frames being filled, and whether what was made for one has come (#963).
    getBeingMade() { open(); return making.get() },
    hasCome(one) { open(); return hasCome(context, one) },
    setFilmOptions(options) { open(); return setFilmOptions(context, options) },
    getSlidesShow(id) { open(); return describeSlidesShow(context, id) },
  }
}
