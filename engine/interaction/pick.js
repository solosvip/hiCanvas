import { getShapeHit, getShapeTextLayout, pointOnGeoLabel, pointOnLines, pointOnWords } from '../../renderer/geometry.js'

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
// A name of a letter or two is as wide as this (H03, J08), though not painted so.
const titleTop = 28, titleLeft = 7, titleReach = 44, titleLeast = 32

export function createPicking({ index, targets, read, measureFrameTitle }) {
  const records = targets.records
  const usable = (id, point) => targets.isSelectable(id) && index.isPointVisible(id, point)
  const scoped = (id, scope) => {
    const focusedGroupId = id ? targets.scopeFor(id, targets.validScope(scope)) : targets.validScope(scope)
    return { id: id && targets.target(id, focusedGroupId), object: id, focusedGroupId }
  }
  // ADR0011: only the host measures system-ui title width. No DOM or saved
  // geometry depends on it.
  function onTitle(shape, local, zoom, margin = hitTolerance) {
    const x = local.x * zoom, y = local.y * zoom
    if (!measureFrameTitle || y > margin || y < -titleTop - margin || x < -titleLeft - margin) return false
    const { w } = getShapeTextLayout(shape, null, { zoom, titleWidth: measureFrameTitle(shape.props.name) })
    return x <= Math.max(w * zoom, titleLeast) - titleLeft + margin
  }
  function look(point, zoom) {
    const tolerance = hitTolerance / zoom
    let outline = null, nearest = Infinity
    for (const id of index.near(point, tolerance, measureFrameTitle ? titleReach / zoom : tolerance)) {
      if (!usable(id, point)) continue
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
  // Hovering and pressing.
  function at(point, state) { return scoped(look(point, state.camera.z), state.focusedGroupId) }
  // A click on nothing still selects an unfilled shape by the place of its label,
  // written or not, and 8 px around: the smallest, the upper one of equals.
  function label(point, state) {
    const tolerance = hitTolerance / state.camera.z
    let best = null, size = Infinity
    for (const id of index.near(point, tolerance)) {
      if (!usable(id, point)) continue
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
    at, label, selected, words, written, within,
    // Hovering goes into a selected group, as far as the object itself.
    hover(point, state) { const { id, object } = at(point, state); return state.selectedIds.includes(id) ? object : id },
    // A double click: what is pressed, or held by its inside, or by its label.
    target(point, state = read()) { return at(point, state).id || selected(point, state) || label(point, state).id },
    // A right press. Nothing under the pointer: the frame it is in.
    menu(point, state) {
      const picked = at(point, state)
      if (picked.id) return picked
      const named = label(point, state)
      return named.id ? named : scoped(within(point).find(id => index.getRecord(id).type === 'frame' && targets.isSelectable(id)) || null, state.focusedGroupId)
    },
    frameAt: (point, accept = () => true) => index.hitsAtPoint(point).find(id => index.getRecord(id)?.type === 'frame' && targets.isSelectable(id) && accept(id)) || null,
  }
}
