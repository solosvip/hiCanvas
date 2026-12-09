import { createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CanvasUi } from './canvas-ui.js'

// The default interface (ADR 0021). Its styles: ui/kit/kit.css and ui/ui.css, which the host
// loads. `mountCanvasUi` adds it to `host` (over the board's element, which it should follow)
// and returns how to take it down again (`menuExtras`: the host's buttons in the row at the top left;
// `editorSwitch`: the main menu's row that opens the board in the old editor; CanvasUi).
export { CanvasUi }

export function mountCanvasUi(host, { interaction, beginToolDrag, navigate, attachMinimap, media, menuExtras, editorSwitch, generation, onError, describe }) {
  const element = host.ownerDocument.createElement('div')
  element.className = 'ui-canvas-host'
  host.append(element)
  const root = createRoot(element)
  const ui = { interaction, beginToolDrag, navigate, attachMinimap, media, menuExtras, editorSwitch, generation, onError, describe }
  root.render(h(StrictMode, null, h(CanvasUi, ui)))
  return { unmount: () => { root.unmount(); element.remove() } }
}
