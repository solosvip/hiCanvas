import { getConnectionTarget, getShapeHit, getShapeTextLayout, pathDistance, pointInPolygon, pointOnGeoLabel, pointOnLines, pointOnWords, polygonArea } from '../../renderer/geometry.js'

// What a pointer is on: the only place that decides it. Read from the isolated
// legacy editor with native mouse, pen and touch, 2026-11-30: every row a fresh
// board, hover, press, click and drag read back (D28, H01-H11). All alike at 25%,
// 100% and 400% and for the three kinds of pointer.
//
// A pointer is on an object up to 8 screen pixels away from its edge: outside of
// shapes, notes, text, pictures and cards; on both sides of an unfilled outline
// and of a frame's edge; from the middle of a line, an arrow or a pen line however
// thick; from the edge of a marker. A written label counts as its box, exactly, a
// frame's title as 28 px above the frame and 8 px more around.
//
// From the top down. Whatever has a body (filled, a line, a label, a title, a
// frame's edge) ends the search. An unfilled outline does not: of several within
// reach the closest is taken, the upper one of equals, and it goes before a body
// further down or a frame's edge, but not before a line or a label. The inside of
// a frame ends the search too, with nothing: what lies beneath cannot be reached.
//
// Different on purpose: ink always counts, however far it reaches beyond those 8
// pixels (legacy misses the rim of a thick line when zoomed in); a distance of
// exactly 8 counts for lines too; exactly on a frame's edge is on the frame (legacy
// has a gap there); and a marker is measured from its painted edge, which legacy
// puts up to half a unit further out.
export const hitTolerance = 8
// On an edge, however the place on it was calculated.
const onEdge = 1e-8
// A name of a letter or two is as wide as this (H03, J08), though not painted so.
const titleTop = 28, titleGap = 4, titleLeft = 7, titleReach = 44, titleLeast = 32

export function createPicking({ index, targets, read, measureFrameTitle }, selectLocked = false) {
  const records = targets.records
  // A right press also finds what is locked (#482), and so does a plain press in the studio (#981).
  const usable = (id, point, locked = false) =>
    (locked || selectLocked ? targets.isShownTarget(id) : targets.isSelectable(id)) && index.isPointVisible(id, point)
  const scoped = (id, scope) => {
    const focusedGroupId = id ? targets.scopeFor(id, targets.validScope(scope)) : targets.validScope(scope)
    return { id: id && targets.target(id, focusedGroupId), object: id, focusedGroupId }
  }
  // ADR0011: only the host measures system-ui title width. No DOM or saved
  // geometry depends on it.
  function onTitle(shape, local, zoom, margin = hitTolerance, bottom = margin) {
    const x = local.x * zoom, y = local.y * zoom
    if (!measureFrameTitle || y > bottom || y < -titleTop - margin || x < -titleLeft - margin) return false
    const { w } = getShapeTextLayout(shape, null, { zoom, titleWidth: measureFrameTitle(shape.props.name) })
    return x <= Math.max(w * zoom, titleLeast) - titleLeft + margin
  }
  function look(point, zoom, locked) {
    const tolerance = hitTolerance / zoom
    let outline = null, nearest = Infinity
    for (const id of index.near(point, tolerance, measureFrameTitle ? titleReach / zoom : tolerance)) {
      if (!usable(id, point, locked)) continue
      const shape = index.getRecord(id), local = index.toLocal(id, point)
      if (shape.type === 'frame' && onTitle(shape, local, zoom)) return id
      const hit = getShapeHit(shape, local, records)
      if (!hit) continue
      const near = hit.ink || hit.distance <= tolerance
      if (shape.type === 'frame') { if (near) return outline || id; if (hit.inside) return outline }
      else if (shape.type === 'line' || shape.type === 'arrow' || shape.type === 'highlight' || shape.type === 'draw' && !hit.closed) { if (near || hit.label) return id }
      else if (hit.filled) { if (near || hit.inside) return outline || id }
      else if (hit.label) return id
      else if (near && hit.distance < nearest) { outline = id; nearest = hit.distance }
    }
    return outline
  }
  // What an end of an arrow holds on to (K01-K10): the object itself, also one in a
  // group, in whatever is locked or in the frame the arrow is in; but no arrow, and
  // nothing that is locked itself. Lines and open pen lines as far around as above,
  // everything else from inside only, a frame by its name as well. In what is not
  // filled it counts whether the point is less than 8 units off its edge: there it is
  // as above, deeper inside only if there is no body beneath, and then the smallest
  // of several. Beneath a frame nothing counts. Lines drawn within an outline do not.
  // Different on purpose: around a line that is neither level nor upright legacy
  // counts only what is in its box, at places not even a pixel beside it; and what
  // cannot be seen is not held on to.
  function hold(point, zoom, around = 0) {
    const tolerance = hitTolerance / zoom, far = Math.max(tolerance, around)
    let outline = null, nearest = hitTolerance, inner = null, smallest = Infinity
    for (const id of index.near(point, far, measureFrameTitle ? titleReach / zoom : far)) {
      const shape = index.getRecord(id), { type, props } = shape
      if (type === 'arrow' || !targets.isHoldable(id) || !index.isPointVisible(id, point)) continue
      const local = index.toLocal(id, point)
      if (type === 'frame' && onTitle(shape, local, zoom, 0, -titleGap)) return id
      const target = getConnectionTarget(shape, records)
      if (!target) continue
      const { lines, open, painted } = target, away = Math.min(...lines.map(line => pathDistance(local, line, !open)))
      if (open) { if (away < tolerance) return id; continue }
      if (away > Math.max(onEdge, around) && !lines.some(line => pointInPolygon(local, line))) continue
      if (type === 'frame') return outline || away >= hitTolerance && inner || id
      if (painted || props.fill !== 'none') return outline || id
      if (getShapeHit(shape, local, records).label) return id
      if (away < nearest) { outline = id; nearest = away }
      else if (polygonArea(lines[0]) < smallest) { inner = id; smallest = polygonArea(lines[0]) }
    }
    return outline || inner
  }
  // Hovering and pressing.
  function at(point, state, locked) { return scoped(look(point, state.camera.z, locked), state.focusedGroupId) }
  // A click on nothing still selects an unfilled shape by the place of its label,
  // written or not, and 8 px around: the smallest, the upper one of equals.
  function label(point, state, locked) {
    const tolerance = hitTolerance / state.camera.z
    let best = null, size = Infinity
    for (const id of index.near(point, tolerance)) {
      if (!usable(id, point, locked)) continue
      const { type, props } = index.getRecord(id), local = index.toLocal(id, point)
      if (type === 'frame' && getShapeHit({ type, props }, local).inside) break
      if (type !== 'geo' || props.fill !== 'none' || !pointOnGeoLabel(props, local, tolerance)) continue
      const { w, h } = index.getLocalBounds(id)
      if (w * h < size) { best = id; size = w * h }
    }
    return scoped(best, state.focusedGroupId)
  }
  // Inside a selected frame or unfilled shape: it is held by its inside too.
  function selected(point, state) {
    const ids = new Set(state.selectedIds)
    if (!ids.size) return null
    return index.near(point).find(id => {
      const hit = ids.has(id) && usable(id, point) && getShapeHit(index.getRecord(id), index.toLocal(id, point), records)
      return hit && hit.inside && !hit.filled
    }) || null
  }
  // Exactly on the words of an object, or where they would be: nothing around them.
  function words(id, point, zoom = read().camera.z) {
    const shape = index.getRecord(id), local = index.toLocal(id, point)
    return shape.type === 'frame' ? onTitle(shape, local, zoom, 0) : pointOnWords(shape, local, records)
  }
  const written = (id, point) => pointOnLines(index.getRecord(id), index.toLocal(id, point), records)
  // Every object the point is in, whatever it is filled with. Containers, link
  // covers, connection ends and copies of what lies under the pointer ask this.
  const within = point => index.hitsAtPoint(point, 0, { geoInterior: true })
  return {
    at, label, selected, words, written, within, hold,
    // Hovering goes into a selected group, as far as the object itself.
    hover(point, state) { const { id, object } = at(point, state); return state.selectedIds.includes(id) ? object : id },
    // A double click: what is pressed, or held by its inside, or by its label.
    target(point, state = read()) { return at(point, state).id || selected(point, state) || label(point, state).id },
    // A right press, which finds what is locked as well (#482). Nothing under the pointer: the frame
    // it is in.
    menu(point, state) {
      const picked = at(point, state, true)
      if (picked.id) return picked
      const named = label(point, state, true)
      const frame = within(point).find(id => index.getRecord(id).type === 'frame' && targets.isShownTarget(id))
      return named.id ? named : scoped(frame || null, state.focusedGroupId)
    },
    frameAt: (point, accept = () => true) => index.hitsAtPoint(point).find(id => index.getRecord(id)?.type === 'frame' && targets.isSelectable(id) && accept(id)) || null,
  }
}
