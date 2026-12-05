import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { UiRoot } from './kit/index.js'
import { Toolbar } from './toolbar.js'

// The default interface over the board (ADR 0021): it lies on top of the canvas, taking the
// pointer only where it has something, in the board's theme. It reads and changes the editor
// only through `interaction` (the editing layer's public interaction); `beginToolDrag` is the
// host's, which starts dragging a tool onto the board from a press; what fails is told to
// `onError`. So far it has the bottom toolbar (#438); the other parts follow (#431).
export function CanvasUi({ interaction, beginToolDrag, onError = () => {} }) {
  const theme = useValue('ui theme', () => interaction.state.get().theme, [interaction])
  const root = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = root.current, view = element?.ownerDocument.defaultView
    if (!element) return undefined
    const measure = () => setWidth(element.clientWidth)
    measure()
    if (!view?.ResizeObserver) return undefined
    const watch = new view.ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [])
  return h(UiRoot, { theme, className: 'ui-canvas' },
    h('div', { className: 'ui-canvas-area', ref: root }),
    width > 0 && h(Toolbar, { interaction, beginToolDrag, width, onError }))
}
