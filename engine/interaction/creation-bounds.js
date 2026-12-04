// Legacy native creation starts with a 1x1 seed at the pointer-down point and resizes it as if
// its bottom-right handle were dragged from the seed's corner to the pointer. The handle moves
// where the seed is seen (`seen`, its bounds at 1x1) and the kept box is carried along, so a
// star or heart is seen filling the dragged box the way legacy has it (#380): (500,350) to
// (650,430) keeps a star at x 499.821, 150.358 x 80.727. Alt keeps the seen center, so
// (+150,+80) becomes 299x159, whereas (-150,-80) becomes 301x161. Shift equalizes the signed
// scales.
export function draggedCreationBounds(start, point, input, frame = false, seen = { x: 0, y: 0, w: 1, h: 1 }) {
  const reach = input.altKey ? 2 : 1
  const scale = {
    x: (seen.w + (point.x - start.x - 1) * reach) / seen.w,
    y: (seen.h + (point.y - start.y - 1) * reach) / seen.h,
  }
  if (input.shiftKey) {
    const size = Math.max(Math.abs(scale.x), Math.abs(scale.y))
    scale.x = (scale.x < 0 ? -1 : 1) * size
    scale.y = (scale.y < 0 ? -1 : 1) * size
  }
  function place(axis, size) {
    const s = scale[axis], length = Math.max(1, Math.abs(s))
    const origin = start[axis] + seen[axis] + (input.altKey ? seen[size] / 2 : 0)
    if (input.altKey) return [origin + (start[axis] + .5 - origin) * s - length / 2, length]
    const near = origin + (start[axis] - origin) * s
    return [s < 0 || frame && s === 0 ? near - length : near, length]
  }
  const [x, w] = place('x', 'w'), [y, h] = place('y', 'h')
  return { x, y, w, h }
}
