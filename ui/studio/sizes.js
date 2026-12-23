// What the code needs to know of the look, read from the sheet's own values when the interface is put in place, so
// that each is written once: how wide the panels are, how long one takes to slide, how far things stand apart.
const names = Object.freeze({
  drawer: '--st-drawer',
  agent: '--st-agent',
  slide: '--st-slow',
  head: '--st-head',
  dock: '--st-dock',
  row: '--st-row',
  tag: '--st-tiny',
  edge: '--st-edge',
  near: '--spacing-sm',
  apart: '--st-gap-card',
  part: '--st-gap-part',
  far: '--st-gap-far',
  quick: '--st-quick-tall',
})
export function readSizes(element) {
  const values = element.ownerDocument.defaultView.getComputedStyle(element),
    sizes = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, Number.parseFloat(values.getPropertyValue(name)) || 0]))
  // What the dock takes of the foot of the board: what floats over it begins there.
  return Object.freeze({ ...sizes, foot: sizes.edge + sizes.dock + sizes.edge })
}
