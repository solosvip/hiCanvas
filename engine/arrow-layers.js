import { getIndicesBetween, isEqual } from '@tldraw/utils'
import { reparentPose } from './container-geometry.js'
import { updateRecord } from './commands/update.js'

const higher = (a, b) => a.index < b.index ? 1 : a.index > b.index ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0

// The lowest place above `below` taken in `layer` by anything but `except`, or with
// `solid` by anything but `except` and arrows, read off the store's indexes of places and
// parents. Each index stays the same object until a shape changes place or parent, so
// while neither does (an end slid along its object, frame by frame) the answer found last
// time still holds.
const found = new WeakMap()
function placeAbove(store, layer, below, except, solid = false) {
  const places = store.query.index('shape', 'index').get(), parents = store.query.index('shape', 'parentId').get()
  let known = found.get(places)
  if (known?.parents !== parents) found.set(places, known = { parents, answers: new Map() })
  const key = `${layer} ${below} ${except} ${solid}`
  if (known.answers.has(key)) return known.answers.get(key)
  let above
  for (const place of places.keys()) {
    if (place > below && (above === undefined || place < above) && [...places.get(place)].some(id => id !== except && store.get(id).parentId === layer && !(solid && store.get(id).type === 'arrow'))) above = place
  }
  known.answers.set(key, above)
  return above
}

/**
 * Where a bound arrow is: in the layer its ends share and just above the highest
 * of what it is bound to (isolated legacy, 2026-12-01, K01, K03, N16-N20).
 * - Bound at both ends, the layer is the innermost container both ends' parents are
 *   in: a group or frame both are in, else the page. At one end, the one the arrow's
 *   own parent and that end's parent are both in. Bound to a frame is outside it.
 * - It is put again when an end is bound, to another object or at another place on
 *   it; when the arrow or an object it is bound to comes to be in another layer or at
 *   another place in its layer; and when a group or frame that has that object comes
 *   to be in another layer. That group or frame only put in front or behind, it stays
 *   (N19). Restyled, moved without changing layer, or let go at one end, it stays.
 *   Already above it with nothing but arrows between, bound or not, it stays; a line
 *   or anything else between, it goes just above (2026-12-03, AL13, AL14, AL20, AL21).
 *   Drawn, it is bound at its start first and at its end when let go, put each time;
 *   copied, it starts just above its original (AR1-AR8, AL6-AL12, #309). So an arrow
 *   grouped alone with what it is not bound to comes out again.
 * - Arrows put in one go are taken from the highest down, so those that go above the
 *   same object keep their order among themselves.
 * Only this batch's net changes are read; a board as it was opened is left as it is.
 * It keeps where the arrow is on the page, and leaves what is locked.
 */
export function reconcileArrows(store, journal) {
  const first = new Map()
  for (const diff of journal) {
    for (const record of Object.values(diff.added)) if (!first.has(record.id)) first.set(record.id, null)
    for (const record of [...Object.values(diff.removed), ...Object.values(diff.updated).map(([before]) => before)]) if (!first.has(record.id)) first.set(record.id, record)
  }
  const arrows = new Set(), moved = new Set(), reparented = new Set()
  for (const [id, before] of first) {
    const after = store.get(id)
    if (after?.typeName === 'binding' && !isEqual(before, after)) arrows.add(after.fromId)
    if (after?.typeName === 'shape' && before?.parentId !== after.parentId) reparented.add(id)
    if (after?.typeName === 'shape' && (before?.parentId !== after.parentId || before?.index !== after.index)) moved.add(id)
  }
  if (!arrows.size && !moved.size) return
  const lineage = id => {
    const chain = [], seen = new Set()
    for (let record = store.get(id); record?.typeName === 'shape' && !seen.has(record.id); record = store.get(record.parentId)) { seen.add(record.id); chain.push(record) }
    return chain
  }
  // The store's own indexes follow each change; the board's only kind of binding is an arrow's.
  const byFrom = store.query.index('binding', 'fromId').get(), byTo = store.query.index('binding', 'toId').get(), children = () => store.query.index('shape', 'parentId').get()
  const boundTo = id => { for (const bindingId of byTo.get(id) || []) arrows.add(store.get(bindingId).fromId) }
  for (const id of moved) { if (byFrom.has(id)) arrows.add(id); boundTo(id) }
  // What is in a group or frame that comes to be in another layer goes along with it.
  const inside = new Set(), stack = [...reparented].flatMap(id => [...children().get(id) || []])
  while (stack.length) { const id = stack.pop(); if (inside.has(id)) continue; inside.add(id); boundTo(id); stack.push(...children().get(id) || []) }
  const snapshot = { store: new Proxy({}, { get: (_, id) => store.get(id) }) }
  for (const arrow of [...arrows].map(id => store.get(id)).filter(record => record?.type === 'arrow').sort(higher)) {
    const targets = [...byFrom.get(arrow.id) || []].map(id => store.get(store.get(id).toId)).filter(Boolean)
    if (!targets.length) continue
    const parents = targets.length > 1 ? targets.map(target => target.parentId) : [arrow.parentId, targets[0].parentId]
    const containers = id => [...lineage(id).map(record => record.id), lineage(id).at(-1)?.parentId ?? id]
    const layer = containers(parents[0]).find(id => parents.every(parent => containers(parent).includes(id)))
    if (!layer || lineage(arrow.id).some(record => record.isLocked) || lineage(layer).some(record => record.isLocked)) continue
    const top = targets.map(target => lineage(target.id).find(record => record.parentId === layer)).filter(Boolean).sort(higher)[0]
    if (!top) continue
    const wall = placeAbove(store, layer, top.index, arrow.id, true)
    if (arrow.parentId === layer && arrow.index > top.index && (wall === undefined || arrow.index < wall)) continue
    const [index] = getIndicesBetween(top.index, placeAbove(store, layer, top.index, arrow.id), 1)
    updateRecord(store, { id: arrow.id, changes: { index, ...(arrow.parentId !== layer && { parentId: layer, ...reparentPose(snapshot, arrow, layer) }) } })
  }
}
