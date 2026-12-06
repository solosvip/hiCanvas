// Where the toolbar that follows the chosen goes (#443), as the old one was read on 2026-12-05:
// centred over the chosen's box on the screen, its foot `gap` above the box's top, never nearer the
// window's edges than `edge` (over the box then, rather than below it); none while the box is
// wholly out of the window. `box` is in the window's pixels, `bar` the toolbar's size, `view` the
// window's; the place is in whole pixels.
export function placeContextToolbar(box, bar, view, { gap, edge }) {
  if (!box || box.x >= view.w || box.y >= view.h || box.x + box.w <= 0 || box.y + box.h <= 0) return null
  const x = Math.min(Math.max(box.x + box.w / 2 - bar.w / 2, edge), view.w - edge - bar.w)
  const y = Math.max(box.y - gap - bar.h, edge)
  return { x: Math.round(x), y: Math.round(y) }
}

// The box on the screen of a box on the board (`bounds`, turned by `rotation` about its top left
// corner), seen through `camera`: the smallest upright box around its corners.
export function screenBox(bounds, rotation, camera) {
  const cos = Math.cos(rotation || 0), sin = Math.sin(rotation || 0)
  const corners = [[0, 0], [bounds.w, 0], [bounds.w, bounds.h], [0, bounds.h]]
    .map(([x, y]) => [(bounds.x + x * cos - y * sin + camera.x) * camera.z, (bounds.y + x * sin + y * cos + camera.y) * camera.z])
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y)
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
}
