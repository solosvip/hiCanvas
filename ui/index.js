import { createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CanvasUi } from './canvas-ui.js'

// The default interface (ADR 0021). Its styles: ui/kit/kit.css and ui/ui.css, which the host
// loads. `mountCanvasUi` adds it to `host` (over the board's element, which it should follow)
// and returns how to take it down again.
export { CanvasUi }

export function mountCanvasUi(host, { interaction, beginToolDrag, navigate, attachMinimap, output, onError }) {
  const element = host.ownerDocument.createElement('div')
  element.className = 'ui-canvas-host'
  host.append(element)
  const root = createRoot(element)
  root.render(h(StrictMode, null, h(CanvasUi, { interaction, beginToolDrag, navigate, attachMinimap, output, onError })))
  return { unmount: () => { root.unmount(); element.remove() } }
}
