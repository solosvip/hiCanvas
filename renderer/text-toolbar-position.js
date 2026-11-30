// Where the format bar goes, in pixels of the canvas element. Legacy placement,
// 2026-11-30: centred above the selection with a gap, whole pixels, kept inside
// the canvas with a margin, hidden while the selection is out of view. The old
// bar covered the text when there was no room above; this one goes below it.
// An address being typed stays in view: hiding it would take the focus from it.
export function placeTextToolbar(selection, view, { w, h, panelWidth, gap, margin, stay = false }) {
  if (!stay && (selection.x > view.w || selection.y > view.h || selection.x + selection.w < 0 || selection.y + selection.h < 0)) return null
  const within = (value, size, room) => Math.max(margin, Math.min(value, room - margin - size))
  // The link panel starts where the buttons did, whatever its own width.
  const x = Math.round(within(selection.x + selection.w / 2 - w / 2, w, view.w))
  const above = Math.round(selection.y - gap - h), below = Math.round(selection.y + selection.h + gap)
  const fits = value => value >= margin && value + h <= view.h - margin
  const y = fits(above) ? above : fits(below) ? below : Math.round(within(above, h, view.h))
  return { x: Math.round(panelWidth ? within(x, panelWidth, view.w) : x), y }
}
