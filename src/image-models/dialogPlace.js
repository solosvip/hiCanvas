// Where the settings dialog sits: wholly inside the window, EDGE pixels from every side, so its
// buttons can always be reached (#576). The stylesheet caps its height at the window less two EDGEs
// (--spacing-lg each) and scrolls the rest inside it, so a dialog taller than the window still fits.
export const EDGE = 16

// Where the dialog first opens: in the middle of the window by its own size (#607), on whole pixels
// so its words stay sharp, and never nearer the edge than EDGE.
export const openingPlace = (view, size) => ({
  x: Math.max(EDGE, Math.round((view.width - size.width) / 2)), y: Math.max(EDGE, Math.round((view.height - size.height) / 2)),
})

// The nearest place to `place` that keeps a dialog of `size` inside a window of `view`: the same
// object when it already fits, so a caller can tell nothing moved.
export function placeInside(place, size, view) {
  const x = Math.min(Math.max(EDGE, view.width - size.width - EDGE), Math.max(EDGE, place.x))
  const y = Math.min(Math.max(EDGE, view.height - size.height - EDGE), Math.max(EDGE, place.y))
  return x === place.x && y === place.y ? place : { x, y }
}
