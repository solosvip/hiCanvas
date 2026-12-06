import { createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CanvasUi } from './canvas-ui.js'
import { focusStylePanel } from './style-panel.js'

// The default interface (ADR 0021). Its styles: ui/kit/kit.css and ui/ui.css, which the host
// loads. `mountCanvasUi` adds it to `host` (over the board's element, which it should follow)
// and returns how to take it down again (`menuExtras`: the host's buttons in the row at the top left,
// CanvasUi), and `focus`, which puts the focus where the editing layer asks (its onRequestFocus) when
// that is in the interface: 'style-panel' (I05). Whether it did.
export { CanvasUi }

export function mountCanvasUi(host, { interaction, beginToolDrag, navigate, attachMinimap, media, menuExtras, generation, onError }) {
  const element = host.ownerDocument.createElement('div')
  element.className = 'ui-canvas-host'
  host.append(element)
  const root = createRoot(element)
  root.render(h(StrictMode, null, h(CanvasUi, { interaction, beginToolDrag, navigate, attachMinimap, media, menuExtras, generation, onError })))
  const places = { 'style-panel': focusStylePanel }
  return { unmount: () => { root.unmount(); element.remove() }, focus: target => places[target]?.(element) ?? false }
}
