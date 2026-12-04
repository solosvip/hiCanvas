import { linePath, arcPath, pointBounds, mul, distance, sub, unit } from './connection-path.js'
import { pathDistance } from './shape-hit.js'
import { connectionContext } from './connection-records.js'
import { boundTerminal, terminalContact } from './connection-binding.js'
import { boundElbowPath } from './connection-elbow.js'
import { arrowHead } from './connection-heads.js'
import { connectionLabel } from './connection-label.js'
import { connectionWidth, CONNECTION_METRICS as m } from './connection-metrics.js'
import { edges } from './dash-pieces.js'

const corners = b => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]
// 2026-12-04, isolated legacy (#379): a line is dashed segment by segment and an elbow leg by
// leg, a leg running on straight through a turn of none; a straight or bent arrow is dashed whole.
function dashRuns(shape, path) {
  if (shape.type === 'line') return (path.pieces || edges(path.points)).map(segment => [segment])
  if (shape.props.kind !== 'elbow') return [path.pieces || edges(path.points)]
  const legs = []
  for (const [a, b] of edges(path.points)) {
    const leg = legs.at(-1), way = sub(b, a), before = leg && sub(leg[1], leg[0])
    if (!way.x && !way.y) continue
    if (before && Math.abs(before.x * way.y - before.y * way.x) < 1e-9 && before.x * way.x + before.y * way.y > 0) leg[1] = b
    else legs.push([a, b])
  }
  return legs.map(leg => [leg])
}
const inBox = (p, b, tolerance = 0) => p.x >= b.x - tolerance && p.x <= b.x + b.w + tolerance && p.y >= b.y - tolerance && p.y <= b.y + b.h + tolerance

// Pure drawing geometry in the connection's LOCAL coordinates. Context is a
// snapshot or {getRecord,childIds,bindingsFrom,bindingsTo}; it is never modified.
// contacts sit on the target contour; body terminals preserve observed spacing. `shapes`
// measures what an arrow is bound to; ./bounds.js gives it and passes this on.
export function connectionGeometry(shape, context, shapes) {
  const props = shape.props, width = connectionWidth(props)
  let path, contacts = null, terminals = null, heads = [], label = null, anchorLine = () => null
  if (shape.type === 'line') path = linePath(props)
  else {
    const reader = connectionContext(context)
    const start = boundTerminal(shape, 'start', reader, shapes), end = boundTerminal(shape, 'end', reader, shapes)
    terminals = { start: start.point, end: end.point }
    const full = props.kind === 'elbow'
      ? boundElbowPath(start, end, props)
      : arcPath(start.point, end.point, props.bend || 0)
    const elbow = props.kind === 'elbow', a = terminalContact(full, 'start', start, elbow), b = terminalContact(full, 'end', end, elbow)
    contacts = { start: a.point, end: b.point }
    // 2026-11-25 legacy rectangle/ellipse samples: no cap touches the contour;
    // capped, non-exact ends leave 10 + half the two stroke widths (m:13.5).
    // From one place on an object to another, without leaving it, there is none.
    const same = start.target?.id === end.target?.id
    const gap = (descriptor, kind, { meets }) => !descriptor.binding || descriptor.binding.props.isExact || same && !meets || ['none', 'pipe'].includes(kind) ? 0 : m.bindingGap * (props.scale || 1) + (width + connectionWidth(descriptor.target.props)) / 2
    let from = a.distance + gap(start, props.arrowheadStart, a), to = b.distance - gap(end, props.arrowheadEnd, b)
    if (from > to) { const middle = (a.distance + b.distance) / 2; from = middle; to = middle }
    path = from === 0 && to === full.length ? full : full.slice(from, to)
    // From the tip along the route to the anchor, for an end that holds on to
    // something without reaching it.
    anchorLine = terminal => {
      const atStart = terminal === 'start', { binding } = atStart ? start : end
      if (!binding || binding.props.isExact) return null
      const { points } = atStart ? full.slice(0, from) : full.slice(to, full.length), { x, y } = full.tangent(atStart ? 0 : 1)
      return { points: atStart ? [...points].reverse() : points, precise: Boolean(binding.props.isPrecise), angle: Math.atan2(y, x) }
    }
    // 2026-12-04, isolated legacy (#377), every head kind: a fifth of the body, at least the pen
    // width and at most three times it; it points at where the body crosses the circle of that
    // radius round the tip, so a bent arrow's head leans into the bend.
    const length = Math.max(width, Math.min(width * m.headFactor, (path.trueLength ?? path.length) / 5)), points = path.points
    // Legacy bound elbows shorten caps to half the terminal leg (l/xl samples).
    const capLength = start => props.kind === 'elbow' && points.length > 1 ? Math.min(length, distance(points[start ? 0 : points.length - 1], points[start ? 1 : points.length - 2]) / 2) : length
    const headAt = (kind, atStart) => {
      const cap = capLength(atStart), tip = path.at(atStart ? 0 : 1), toward = sub(path.away(atStart, cap), tip)
      const along = atStart ? path.tangent(0) : mul(path.tangent(1), -1)
      return arrowHead(kind, tip, Math.hypot(toward.x, toward.y) > 1e-9 ? unit(toward) : along, cap)
    }
    heads = [headAt(props.arrowheadStart, true), headAt(props.arrowheadEnd, false)].filter(Boolean)
    label = connectionLabel(props, path)
  }
  const bounds = pointBounds([...path.points, ...heads.flatMap(h => h.points), ...(label ? corners(label.bounds) : [])])
  return { type: shape.type, path, width, contacts, terminals, heads, label, bounds, anchorLine, dashRuns: dashRuns(shape, path),
    contour: { outline: [...path.points, ...heads.flatMap(h => h.points), ...(label ? corners(label.bounds) : [])], decorations: [], ellipse: null },
    hit(point, tolerance = 0) {
      return Boolean(label && inBox(point, label.bounds, tolerance)) || this.measure(point).distance <= Math.max(width / 2, tolerance)
    },
    measure(point) {
      const distance = Math.min(pathDistance(point, path.points), ...heads.map(head => pathDistance(point, head.points, head.closed)))
      return { distance, inside: false, filled: false, ink: distance <= width / 2, label: Boolean(label) && inBox(point, label.box) }
    },
  }
}
