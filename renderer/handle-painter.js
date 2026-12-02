// Corners, the rotate handle and the bars of a selection box, and the points of
// connections and notes. 2026-11-30 and 12-01, isolated legacy, its overlay canvas
// read back at one and four pixels to the CSS pixel, at zooms from 25% to 400%, on a
// light and a dark board: the same screen size at every zoom, never snapped to a
// pixel, all in the blue of the outlines.
// - Corner: 8 px square, filled with the colour of the board, its 1.5 px line astride
//   the edge (9.5 across); turned with the object. No line of the box shows inside.
// - Rotate handle, for a finger: ring of 4.5 px radius filled likewise, its centre
//   15.75 px out. Bar of a text, for a finger: 4 by 18 px, round ends.
// - While a picture is cropped: outside each corner of its box an L 8/3 px wide, which
//   runs 8 px along both sides; in the middle of each side a bar as wide, 16 px long.
//   Plain blue, no ring of its own colour, turned with the picture (N01, N02).
// - Point: ring of 4 px radius, white inside on either board; where a finger could
//   add one to a line, 3 px. Note: half a disc of 3 px outside its edge, no line.
// - Under the mouse or pressed, a halo of 12 px radius over the outline and under
//   the point. Legacy drew one of 20 px around the point a finger had let go of, and
//   none while it was pressed; ours is there while it is pressed.
// - Where an elbow's end can be put on an object: the same points, and the halo around
//   the one it is at. Anywhere else on the edge there is only a halo, of 8 px (L12).
const turn = Math.PI * 2

// One path: two bars would be darker where their faint edges cross.
function cropCorner(context, { cropWidth: wide, cropArm: arm }, outX, outY) {
  context.beginPath()
  for (const [x, y] of [[wide, wide], [-arm, wide], [-arm, 0], [0, 0], [0, -arm], [wide, -arm]]) context.lineTo(x * outX, y * outY)
  context.closePath(); context.fill()
}
const sides = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }
function cropSide(context, { cropWidth: wide, cropBar: long }, [outX, outY]) {
  context.fillRect(outX ? Math.min(0, wide * outX) : -long / 2, outY ? Math.min(0, wide * outY) : -long / 2, outX ? wide : long, outY ? wide : long)
}

export function paintSelectionHandles(context, { view, ratio, paint }, { kind, bounds, rotation = 0, handles }) {
  const cos = Math.cos(rotation), sin = Math.sin(rotation)
  // One CSS pixel is one unit, with the handle at the origin and the box upright.
  const at = ({ x, y }, dx = 0, dy = 0) => {
    const px = (bounds.x + x * cos - y * sin + view.x) * view.z, py = (bounds.y + x * sin + y * cos + view.y) * view.z
    context.setTransform(cos * ratio, sin * ratio, -sin * ratio, cos * ratio, (px + dx * cos - dy * sin) * ratio, (py + dx * sin + dy * cos) * ratio)
  }
  Object.assign(context, { strokeStyle: paint.color, lineWidth: paint.stroke, lineJoin: 'miter' })
  for (const handle of handles) {
    if (handle.hidden) continue
    if (kind === 'crop' && !handle.touch) {
      if (handle.kind !== 'resize') continue
      at(handle); context.fillStyle = paint.color
      if (handle.corner) cropCorner(context, paint, handle.x ? 1 : -1, handle.y ? 1 : -1)
      else cropSide(context, paint, sides[handle.id])
    } else if (handle.corner) {
      at(handle)
      context.fillStyle = paint.handleFill; context.fillRect(-paint.corner / 2, -paint.corner / 2, paint.corner, paint.corner)
      context.strokeRect(-paint.corner / 2, -paint.corner / 2, paint.corner, paint.corner)
    } else if (handle.bar) {
      at(handle)
      context.fillStyle = paint.color; context.beginPath(); context.roundRect(-paint.barWidth / 2, -paint.barLength / 2, paint.barWidth, paint.barLength, paint.barWidth / 2); context.fill()
    } else if (handle.touch) {
      at(handle, handle.directionX * paint.rotateOffset, handle.directionY * paint.rotateOffset)
      ring(context, paint, paint.rotateRadius, paint.handleFill)
    }
  }
}

function ring(context, paint, radius, fill) {
  context.beginPath(); context.arc(0, 0, radius, 0, turn)
  context.fillStyle = fill; context.fill()
  context.strokeStyle = paint.color; context.lineWidth = paint.stroke; context.stroke()
}

function halo(context, paint, radius) {
  context.fillStyle = paint.halo; context.beginPath(); context.arc(0, 0, radius, 0, turn); context.fill()
}

export function paintPlaces(context, { view, ratio, paint }, { points, at, edge }) {
  const to = ({ x, y }) => context.setTransform(ratio, 0, 0, ratio, (x + view.x) * view.z * ratio, (y + view.y) * view.z * ratio)
  if (at) { to(at); halo(context, paint, edge ? paint.haloSmall : paint.haloRadius) }
  for (const point of points) { to(point); ring(context, paint, paint.point, paint.pointFill) }
}

export function paintPoints(context, { view, ratio, paint }, { kind, handles, activeId, touch }) {
  const at = ({ x, y }) => context.setTransform(ratio, 0, 0, ratio, (x + view.x) * view.z * ratio, (y + view.y) * view.z * ratio)
  const active = handles.find(handle => handle.id === activeId)
  if (active) { at(active); halo(context, paint, touch ? paint.haloTouch : paint.haloRadius) }
  for (const handle of handles) {
    if (handle.hidden) continue
    at(handle)
    if (kind === 'note') { context.fillStyle = paint.color; context.beginPath(); context.arc(0, 0, paint.pointSmall, handle.angle - turn / 4, handle.angle + turn / 4); context.fill() }
    else ring(context, paint, handle.kind === 'create' && touch ? paint.pointSmall : paint.point, paint.pointFill)
  }
}
