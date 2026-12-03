// hiCanvas's own icons, only where Lucide, the canvas's one icon family, has none
// (DESIGN.md「图标」). Each is drawn to Lucide's rules: a 24 grid, 2-unit lines with
// round ends and joins, at least 1 unit clear of the edge and 2 between parts. They have
// the same form as the icons of `lucide`, a list of [tag, attributes], so either kind
// is used the same way.

// The turn cursor at a top left corner: a quarter turn bowed out towards the corner, a
// head on each end, centred on the grid so it turns about its middle (#302).
export const RotateCorner = Object.freeze([
  ['path', { d: 'M8 19A11 11 0 0 1 19 8' }],
  ['path', { d: 'm5 16 3 3 3-3' }],
  ['path', { d: 'm16 5 3 3-3 3' }],
])
