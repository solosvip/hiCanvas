import { getConnectionTarget } from '../../renderer/geometry.js'
import { clamp, connectionCoordinates, nearestOn } from './connection-coordinates.js'
import { holdsCommand } from './modifiers.js'

export function captureBindingTargets(context, shapeId, previous) {
  const ids = [...new Set(context.targets.records.bindingsFrom(shapeId).map(binding => binding.toId))].sort(), targetIds = JSON.stringify(ids)
  if (previous?.targetIds === targetIds) return previous
  const dependencies = new Set(), groups = new Set()
  for (const id of ids) {
    for (const record of context.targets.lineage(id)) dependencies.add(record.id)
    if (context.index.getRecord(id)?.type === 'group') {
      const pending = [id]
      for (const parent of pending) {
        groups.add(parent)
        for (const child of context.targets.records.childIds(parent)) {
          dependencies.add(child)
          if (context.index.getRecord(child)?.type === 'group') pending.push(child)
        }
      }
    }
  }
  // Capture each bound group's subtree once. Incremental changes invalidate
  // it, including membership changes; pointer moves never rescan that subtree.
  let valid = true
  return Object.assign(() => valid, { targetIds, apply(changes) {
    for (const record of [...Object.values(changes.added), ...Object.values(changes.removed), ...Object.values(changes.updated).flat()]) {
      if (dependencies.has(record.id) || record.typeName === 'shape' && groups.has(record.parentId)) { valid = false; break }
    }
  } })
}

// What a connection's end would hold on to at a point. The line around it says so
// while an arrow can be drawn, and while one of its ends is pressed or dragged.
// Nothing with Ctrl or Command (K01).
export function bindingTargetAt(context, point, input, { camera } = context.read()) {
  const targetId = input.ctrlKey || holdsCommand(input, context) ? null : context.pick.hold(point, camera.z)
  return { targetId, ...(targetId && getConnectionTarget(context.index.getRecord(targetId), context.targets.records)) }
}

// Where an end holds on to an object. Native synthetic rectangles, 2026-11-26: Alt
// AFTER handle-down makes it exact/precise. Precise dwell was false at 200ms and
// true at 300ms. 300ms is our explicit policy within that observed interval, not an
// asserted legacy constant. On a line or a pen line it is at once the place on it
// that is closest to the pointer, with Alt the pointer's own (K04, K09).
export function createTerminalBinding(context, shapeId, terminal) {
  let candidate = null, entered = 0
  const { index, targets } = context
  const original = targets.records.bindingsFrom(shapeId).find(binding => binding.props.terminal === terminal)
  let bindingId = original?.id || null
  function commands(point, input) {
    const { targetId, bounds, open, lines } = bindingTargetAt(context, point, input)
    if (candidate !== targetId) { candidate = targetId; entered = input.time }
    const existing = targets.records.bindingsFrom(shapeId).filter(b => b.props.terminal === terminal)
    if (!targetId) return existing.map(b => ({ type: 'delete', ids: [b.id] }))
    const edge = open && !input.altKey, precise = edge || input.altKey || input.time - entered >= 300
    const local = connectionCoordinates(index, targetId).local(point), place = edge ? nearestOn(lines[0], local).point : local
    const along = (value, from, size) => size ? clamp((value - from) / size) : 0
    const normalizedAnchor = precise ? { x: along(place.x, bounds.x, bounds.w), y: along(place.y, bounds.y, bounds.h) } : { x: .5, y: .5 }
    bindingId ||= existing[0]?.id || `binding:${globalThis.crypto.randomUUID()}`
    const previous = existing.find(binding => binding.id === bindingId) || original
    return [...existing.filter(b => b.id !== bindingId).map(b => ({ type: 'delete', ids: [b.id] })), { type: 'put', record: {
      ...previous, id: bindingId, typeName: 'binding', type: 'arrow', fromId: shapeId, toId: targetId, meta: previous?.meta || {},
      props: { ...previous?.props, terminal, normalizedAnchor, isExact: input.altKey, isPrecise: precise, snap: edge ? 'edge' : precise ? 'none' : 'center' },
    } }]
  }
  return { commands, look: (point, input) => bindingTargetAt(context, point, input).targetId, get targetId() { return candidate }, get needsFrame() { return Boolean(candidate) } }
}
