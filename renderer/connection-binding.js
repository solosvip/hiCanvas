import { fromPage, toPage } from './connection-records.js'
import { sub, lerp, distance, pointBounds } from './connection-path.js'
import { pointInPolygon } from './shape-hit.js'

// What an arrow holds on to, in the object's own coordinates (isolated legacy,
// 2026-12-01, K04, K09): the path of a line, and the middle of a pen line, which is
// open unless the pen came back to where it began; a painted dot by its ink; a marker
// and a stroke legacy counts as a dot by what legacy measures them by (#378: the
// marker's outline, a circle round the dot); the outline of everything else. A group is the box around
// what is in it. An arrow is bound to the object itself now, but boards may hold
// one bound to a group. `shapes` measures the object: { bounds, contour } of every type,
// given by ./bounds.js, which also measures arrows (an arrow may hold on to a line).
function targetOutline(context, target, shapes, visiting = new Set()) {
  if (visiting.has(target.id)) return null
  visiting.add(target.id)
  const contour = shapes.contour(target)
  if (contour?.center) {
    const painted = target.type === 'highlight' || contour.compact
    if (painted) return { bounds: contour.bounds, lines: contour.dot ? contour.outlines : [contour.measured], open: false, painted }
    return { bounds: pointBounds(contour.center), lines: [contour.center], open: !contour.closed, painted }
  }
  if (contour?.outline?.length) return { bounds: shapes.bounds(target), lines: [contour.outline], open: target.type === 'line', painted: false }
  if (target.type !== 'group') return null
  const points = context.childIds(target.id).flatMap(id => {
    const child = context.getRecord(id), outline = child && targetOutline(context, child, shapes, visiting)
    return outline ? outline.lines.flat().map(p => fromPage(context, target, toPage(context, child, p))) : []
  })
  if (!points.length) return null
  const b = pointBounds(points)
  return { bounds: b, lines: [[{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]], open: false, painted: false }
}

// Editing normalizes anchors against exactly the same local box as drawing, and
// asks the same outline what is open: an arrow goes to the place on it.
export function connectionTarget(target, context, shapes) { return targetOutline(context, target, shapes) }

const kept = value => Math.min(Math.max(value, .001), .999)
export function boundTerminal(shape, terminal, context, shapes) {
  const binding = context.bindingsFrom(shape.id).find(b => b.props.terminal === terminal)
  const target = binding && context.getRecord(binding.toId)
  if (!target || target.id === shape.id) return { point: { ...shape.props[terminal] } }
  const outline = targetOutline(context, target, shapes)
  if (!outline?.bounds) return { point: { ...shape.props[terminal] } }
  // What is saved, on purpose: an elbow's anchor can be outside, that of the others is
  // kept a thousandth inside; with both ends on one object theirs is always used.
  const b = outline.bounds, elbow = shape.props.kind === 'elbow', shared = context.bindingsFrom(shape.id).some(other => other.props.terminal !== terminal && other.toId === target.id)
  const { x, y } = binding.props.isPrecise || shared && !elbow ? binding.props.normalizedAnchor : { x: .5, y: .5 }, anchor = elbow ? { x, y } : { x: kept(x), y: kept(y) }
  const local = { x: b.x + b.w * anchor.x, y: b.y + b.h * anchor.y }
  const convert = p => fromPage(context, shape, toPage(context, target, p))
  const lines = outline.lines.map(line => line.map(convert)), point = convert(local)
  const distances = [anchor.x * b.w, anchor.y * b.h, (1 - anchor.x) * b.w, (1 - anchor.y) * b.h]
  const edge = distances.indexOf(Math.min(...distances)), normals = [{ x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }]
  const normal = sub(convert({ x: local.x + normals[edge].x, y: local.y + normals[edge].y }), point)
  return { point, binding, target, lines, open: outline.open, bounds: pointBounds(lines.flat()), normal: binding.props.isPrecise && (anchor.x !== .5 || anchor.y !== .5) ? cardinalDirection({ x: 0, y: 0 }, normal) : null }
}

const cross = (a, b) => a.x * b.y - a.y * b.x
function intersection(a, b, c, d) {
  const ab = sub(b, a), cd = sub(d, c), det = cross(ab, cd)
  if (Math.abs(det) < 1e-12) return null
  const relative = sub(c, a), t = cross(relative, cd) / det, u = cross(relative, ab) / det
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? Math.max(0, Math.min(1, t)) : null
}

// Intersect the actual route with the target contour. The shared contour's
// ellipse tolerance is <=.1; route subdivision is <=.025 canvas units.
// An arrow ends where, coming from its other end, it first meets the object, also
// one that it crosses several times (K05, K07, K11). What meets the other end itself
// does not count; from inside it is where the arrow comes back in, and where it does
// not, it has met nothing. An elbow still ends at the crossing closest to its own
// end: its way around the object is not settled.
export function terminalContact(path, terminal, descriptor, elbow = false) {
  const start = terminal === 'start', own = start ? 0 : path.length, far = path.length - own
  if (!descriptor.binding || descriptor.binding.props.isExact) return { point: path.at(start ? 0 : 1), distance: own, meets: false }
  const contacts = []
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1], b = path.points[i]
    for (const line of descriptor.lines) for (let j = descriptor.open ? 1 : 0; j < line.length; j++) {
      const t = intersection(a, b, line[(j + line.length - 1) % line.length], line[j])
      if (t !== null) contacts.push({ point: lerp(a, b, t), distance: path.lengths[i - 1] + distance(a, b) * t, meets: true })
    }
  }
  const from = elbow ? own : far, away = contact => Math.abs(contact.distance - from), along = (a, b) => away(a) - away(b)
  const met = (elbow ? contacts : contacts.filter(contact => away(contact) > 1e-6)).sort(along)
  if (!elbow && !descriptor.open && met.length && inside(descriptor.lines, path.atDistance((from + met[0].distance) / 2))) {
    return met.find(contact => away(contact) - away(met[0]) > 1e-6) || { ...met[0], meets: false }
  }
  return met[0] || { point: { ...descriptor.point }, distance: own, meets: false }
}
const inside = (lines, point) => lines.some(line => pointInPolygon(point, line))

export function cardinalDirection(a, b) {
  const d = sub(b, a)
  return Math.abs(d.x) >= Math.abs(d.y) ? { x: Math.sign(d.x) || 1, y: 0 } : { x: 0, y: Math.sign(d.y) || 1 }
}
