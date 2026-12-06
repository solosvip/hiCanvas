import { genBottom, genEdge, genMax, genMin, genOffset } from './kit/index.js'

// As wide as this many of the frame's own widths on the screen, within ui-gen-min and ui-gen-max.
const widths = 2.6
const clamp = (n, low, high) => Math.min(Math.max(n, low), high)

// Where the panel under a chosen AI frame goes (#447), as the old one was read on 2026-12-06: under the
// frame's box on the screen (`box`, in the window's pixels), ui-gen-offset below it and centred on it,
// never nearer the window's sides and top than ui-gen-edge, and its foot (it is `height` high) never
// nearer the window's bottom than ui-gen-bottom, which keeps the toolbar clear: over the frame then. It
// stays in the window whatever part of the frame is out of it. In a window too small for it, it is as
// wide and at most as high as leaves ui-gen-edge either side (`most`). `view` is the window's size.
export function placeGenerationPanel(box, height, view) {
  const w = Math.min(genMax, Math.max(genMin, box.w * widths), view.w - 2 * genEdge)
  const x = clamp(box.x + box.w / 2 - w / 2, genEdge, Math.max(genEdge, view.w - w - genEdge))
  const y = clamp(box.y + box.h + genOffset, genEdge, Math.max(genEdge, view.h - height - genBottom))
  return { x, y, w, most: view.h - 2 * genEdge }
}
