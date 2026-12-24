import { describeGenerationPanel, setFilmOptions } from './generation-panel.js'
import { describeMediaToolbar } from './media-toolbar.js'
import { describeSlidesShow } from './slides-show.js'
import { isSlidesContainer } from '../slides-layout.js'

// Whether a shape has words written in it.
const written = shape => Boolean(shape?.props.richText?.content?.some(block => block.content?.length))

// What is chosen, for a toolbar over it (#948): under the select tool while no text is being written,
// each chosen shape's kind (a slide set's being 'slides'), whether it has words, and whether it may be
// changed, it and what holds it unlocked. Null where there is none.
export function describeChosen({ session, read, targets }) {
  const { selectedIds, toolId, textEditing } = read()
  if (toolId !== 'select' || textEditing || !selectedIds.length) return null
  return Object.freeze(selectedIds.map(id => {
    const shape = session.store.get(id)
    const type = isSlidesContainer(shape) ? 'slides' : shape?.type ?? null
    return Object.freeze({ id, type, written: written(shape), editable: targets.isSelectable(id) })
  }))
}

// The interaction's readers of what is chosen: what stands over it, under it and in the slides' show,
// and the one change the panel under a film frame makes. `open` throws once the interaction is closed.
export const chosenReaders = (context, open) => ({
  // Each chosen thing's kind, for a toolbar over them (#948).
  getChosen() { open(); return describeChosen(context) },
  getMediaToolbar() { open(); return describeMediaToolbar(context) },
  getGenerationPanel() { open(); return describeGenerationPanel(context) },
  setFilmOptions(options) { open(); return setFilmOptions(context, options) },
  getSlidesShow(id) { open(); return describeSlidesShow(context, id) },
})
