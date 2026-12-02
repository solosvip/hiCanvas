import { clamp, distance, nearestOn } from './connection-coordinates.js'

// Where on an object an end is put that is aimed at a place on it, from the isolated
// legacy editor (2026-12-01, K04, K09, L03-L17): where the pointer is, or in the
// middle if that is less than 15% of the shorter side of its box away. That is a
// length on the board taken for one on the screen, at any zoom, of 4 to 16 pixels.
// On a line or a pen line the place on it that is closest. With Alt always where the
// pointer is.
// An elbow's end has more to go to, the first of these that is near enough:
// - the middle, of 4 to 24;
// - beside one of the axes through the middle, of 4 to 16, the point where the axis
//   leaves the object on the pointer's side; of two axes the nearer one, or up and down;
// - one of these points, of 4 to 24;
// - the edge, from inside and outside, of 4 to 20.
// There are no such points on sides less than 32 screen pixels apart.
const reach = ({ w, h }, most) => Math.min(Math.max(Math.min(w, h) * .15, 4), most)
const middle = Object.freeze({ x: .5, y: .5 }), smallest = 32

export const centred = Object.freeze({ anchor: middle, snap: 'center' })

// Where a line through the middle crosses an outline before and after it.
function crossings(lines, centre, along, across) {
  const found = lines.flatMap(line => line.flatMap((b, i) => {
    const a = line[(i + line.length - 1) % line.length], t = (centre[across] - a[across]) / (b[across] - a[across])
    return t >= 0 && t <= 1 ? [a[along] + (b[along] - a[along]) * t] : []
  }))
  const before = found.filter(value => value <= centre[along]), after = found.filter(value => value >= centre[along])
  return [before.length ? Math.min(...before) : null, after.length ? Math.max(...after) : null]
}
export function edgePoints({ bounds, lines, open }, zoom) {
  if (open) return []
  const centre = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
  const on = (along, across, size) => size * zoom < smallest ? [] : crossings(lines, centre, along, across).map((value, i) => value === null ? null : { axis: along, after: i === 1, point: { [along]: value, [across]: centre[across] } }).filter(Boolean)
  return [...on('y', 'x', bounds.h), ...on('x', 'y', bounds.w)]
}

export function landing(target, point, { exact, zoom, elbow }) {
  const { bounds, open, lines } = target, near = (from, most) => distance(from, point) * zoom < reach(bounds, most)
  const along = (value, from, size) => !size ? 0 : elbow ? (value - from) / size : clamp((value - from) / size)
  const on = ({ x, y }, snap) => ({ anchor: { x: along(x, bounds.x, bounds.w), y: along(y, bounds.y, bounds.h) }, snap, point: { x, y } })
  if (exact) return on(point, 'none')
  if (open) return on(nearestOn(lines[0], point).point, 'edge')
  const centre = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
  if (near(centre, elbow ? 24 : 16)) return centred
  if (!elbow) return on(point, 'none')
  // Which axis is decided before whether it has points. Equally near to both, to
  // less than any rounding, it is the upright one.
  const points = edgePoints(target, zoom), off = { x: point.x - centre.x, y: point.y - centre.y }, aside = { x: Math.abs(off.y) * zoom, y: Math.abs(off.x) * zoom }
  const axis = aside.y < aside.x + 1e-6 ? 'y' : 'x', within = reach(bounds, 16)
  const taken = aside[axis] < within && points.find(side => side.axis === axis && side.after === off[axis] > 0)
    || points.filter(side => near(side.point, 24)).sort((a, b) => distance(a.point, point) - distance(b.point, point))[0]
  if (taken) return on(taken.point, 'edge-point')
  const edge = lines.map(line => nearestOn([...line, line[0]], point)).reduce((a, b) => b.distance < a.distance ? b : a)
  return near(edge.point, 20) ? on(edge.point, 'edge') : on(point, 'none')
}
