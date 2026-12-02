import { getConnectionTarget } from '../../renderer/geometry.js'
import { connectionCoordinates } from './connection-coordinates.js'
import { centred, landing } from './landing.js'
import { holdsCommand } from './modifiers.js'
import { createPace } from './pointer-pace.js'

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

// Where an end holds on to an object (isolated legacy, 2026-12-01, K01-L13): first to
// the object as such, so that the arrow points at its middle. The place that is
// pointed at counts
// - if the pointer comes onto it no faster than half a screen pixel per millisecond;
//   coming off another object it is the same;
// - once it has been on it for 320 ms, wherever it was meanwhile;
// - when it was held on to at such a place and the pointer has not been off it since;
// - when the other end is at such a place on the same object;
// - on lines and with Alt.
// With both ends in one place there would be nothing to draw: the end keeps away from
// the start by a twentieth of the width. Different on purpose: where it is the start
// that is dragged, the end goes back to its place as soon as it can.
const slow = .5, apart = .05
export const dwell = 320
export function createTerminalBinding(context, shapeId, terminal, press, grip) {
  const { index, targets } = context, pace = createPace(press)
  const bindingAt = end => targets.records.bindingsFrom(shapeId).find(({ props }) => (props.terminal === terminal) === end)
  const original = bindingAt(true), beside = bindingAt(false)
  let bindingId = original?.id || null
  let { targetId: candidate, counts, since } = grip || { targetId: original?.toId ?? null, counts: Boolean(original?.props.isPrecise), since: null }
  const matches = (a, b) => a.x === b.x && a.y === b.y
  const beyond = ({ x, y }) => ({ x: x + apart, y })
  function commands(point, input) {
    const target = bindingTargetAt(context, point, input), { targetId } = target, exact = Boolean(input.altKey)
    pace.add(input)
    if (candidate !== targetId) { candidate = targetId; counts = pace.speed <= slow; since = null }
    since ??= input.time
    counts ||= input.time - since >= dwell
    const existing = targets.records.bindingsFrom(shapeId).filter(b => b.props.terminal === terminal), other = bindingAt(false), shared = targetId && other?.toId === targetId
    const isPrecise = Boolean(exact || target.open || counts || shared && other.props.isPrecise)
    const { anchor, snap } = targetId && isPrecise ? landing(target, connectionCoordinates(index, targetId).local(point), { exact, zoom: context.read().camera.z }) : centred
    const result = []
    if (terminal === 'start' && beside && other?.id === beside.id) {
      const own = beside.props.normalizedAnchor, normalizedAnchor = shared && matches(own, anchor) ? beyond(own) : own
      if (!matches(normalizedAnchor, other.props.normalizedAnchor)) result.push({ type: 'put', record: { ...other, props: { ...other.props, normalizedAnchor } } })
    }
    if (!targetId) return [...result, ...existing.map(b => ({ type: 'delete', ids: [b.id] }))]
    const normalizedAnchor = terminal === 'end' && shared && matches(other.props.normalizedAnchor, anchor) ? beyond(anchor) : anchor
    bindingId ||= existing[0]?.id || `binding:${globalThis.crypto.randomUUID()}`
    const previous = existing.find(binding => binding.id === bindingId) || original
    return [...result, ...existing.filter(b => b.id !== bindingId).map(b => ({ type: 'delete', ids: [b.id] })), { type: 'put', record: {
      ...previous, id: bindingId, typeName: 'binding', type: 'arrow', fromId: shapeId, toId: targetId, meta: previous?.meta || {},
      props: { ...previous?.props, terminal, normalizedAnchor, isExact: exact, isPrecise, snap },
    } }]
  }
  return { commands, look: (point, input) => bindingTargetAt(context, point, input).targetId, get targetId() { return candidate }, get needsFrame() { return Boolean(candidate && !counts) } }
}
