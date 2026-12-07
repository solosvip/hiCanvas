import { createElement as h, useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useValue } from '@tldraw/state-react'
import { contextToolbarEdge, contextToolbarGap } from './kit/index.js'
import { placeContextToolbar, screenBox } from './context-toolbar-place.js'

// While these, the chosen stays where it is and the toolbar over it shows (zoomed from its own
// slider, it stays: the slider is in it); dragged, resized, turned or cropped by the pointer, it goes
// until let go, as the old one does.
const resting = new Set(['idle', 'cropping', 'crop-zooming', 'pointing', 'panning'])

// The chosen's box on the screen (the crop's while cropping), or none while it moves or is boxless.
export function chosenBox(state) {
  const { overlays, camera, mode } = state, item = overlays[0]
  if (!resting.has(mode) || !item || !['selection', 'crop'].includes(item.kind)) return null
  return screenBox(item.bounds, item.rotation, camera)
}

// The toolbar that follows the chosen (#443), as the old one: the menus' surface, centred over the
// chosen's box ui-context-toolbar-gap above it, never nearer the window's edges than
// ui-context-toolbar-edge (placeContextToolbar); following the view, gone while the chosen moves or
// while it is wholly out of the window. Where the window has less room than it needs with its
// words, its labelled tools show their icons only (#539), their names still in their tooltips and
// read aloud; the words come back once there is room. `label` names it; its parts are `children`.
export function ContextToolbar({ interaction, label, testId, children }) {
  const shown = useValue('context toolbar box', () => {
    const state = interaction.state.get(), box = chosenBox(state)
    return box && JSON.stringify({ box, view: state.viewport })
  }, [interaction])
  const [element, setElement] = useState(null)
  const [size, setSize] = useState(null)
  // How wide it is with its words, read while they show.
  const [worded, setWorded] = useState(null)
  // Its own size, read once it is drawn and whenever it changes: a part's words changing in place
  // (Export becoming Exporting, #539) grow it without drawing it again, and near the window's edge
  // it would then stick out; so that is put right before the window shows it.
  const measure = at => {
    if (!at) return
    const next = { w: at.offsetWidth, h: at.offsetHeight }
    setSize(size => next.w === size?.w && next.h === size?.h ? size : next)
    if (!at.hasAttribute('data-compact')) setWorded(next.w)
  }
  useLayoutEffect(() => measure(element))
  useLayoutEffect(() => {
    const Observer = element?.ownerDocument.defaultView?.ResizeObserver
    if (!Observer) return
    const observer = new Observer(() => flushSync(() => measure(element)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  if (!shown) return null
  const { box, view } = JSON.parse(shown)
  const compact = worded !== null && worded > view.w - 2 * contextToolbarEdge
  const place = size && placeContextToolbar(box, size, view, { gap: contextToolbarGap, edge: contextToolbarEdge })
  if (size && !place) return null
  // Drawn unseen first, to be measured.
  return h('div', {
    ref: setElement, role: 'toolbar', 'aria-label': label, 'data-testid': testId, 'data-measuring': place ? undefined : true,
    'data-compact': compact || undefined,
    className: 'ui-menu ui-context-toolbar', style: place && { '--ui-context-x': `${place.x}px`, '--ui-context-y': `${place.y}px` },
  }, children)
}
