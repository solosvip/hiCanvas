// #212 legacy v0.0.106 print range, offscreen native Mod+P on synthetic boards
// (recorded viewBox, runs print-1796020512381 and print-1796021517598):
// - 160x100 at (230,220) prints as 224x164 at (198,188): 32 around the page
//   bounds. Stroke width (xl at scale 8), zoom and tool do not change it.
// - Exactly one image or one frame has no margin, whether selected, inside a
//   group, rotated (its page box) or simply the only shape of the page. Two
//   images, a group or a note keep 32.
// - What ancestors' frames cut off is not part of the range; a shape cut off
//   completely prints nothing.
// - 199994x194 and 29994x29944 ranges print as they are. The renderer caps the
//   declared picture size instead; the content is vector and fits one sheet.
export const PRINT_PADDING = 32

export function printRange({ store }, ids) {
  const roots = ids ? ids.map(id => store[id]) : Object.values(store).filter(record => record.typeName === 'shape' && store[record.parentId]?.typeName === 'page')
  const alone = roots.length === 1 && ['image', 'frame'].includes(roots[0].type)
  return { measure: 'geometry', padding: alone ? 0 : PRINT_PADDING, fit: true }
}
