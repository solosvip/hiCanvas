import { getConnectionTarget } from '../../renderer/geometry.js'
import { connectionCoordinates } from './connection-coordinates.js'
import { happenedAt } from './input.js'
import { centred, edgePoints, landing } from './landing.js'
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
// Nothing with Ctrl or Command (K01). An elbow also to what is up to 8 away from it on
// the board (L06).
const around = 8
const refuses = (input, context) => input.ctrlKey || holdsCommand(input, context)
const targetOf = (context, targetId) => ({ targetId, ...(targetId && getConnectionTarget(context.index.getRecord(targetId), context.targets.records)) })
export function bindingTargetAt(context, point, input, { camera, elbow }) {
  return targetOf(context, refuses(input, context) ? null : context.pick.hold(point, camera.z, elbow ? around : 0))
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
export const noTarget = Object.freeze({ bindingTargetId: null, bindingPlaces: null })
export const dwell = 320
// What is shown of it (L12): for an elbow the points of the object its end can be at,
// around which it is, and where on the edge. None of that with Alt.
export function targetShown(context, target, point, { exact, counts, elbow, zoom }) {
  const { targetId } = target
  if (!targetId) return noTarget
  if (!elbow || exact) return { bindingTargetId: targetId, bindingPlaces: null }
  const { local, page } = connectionCoordinates(context.index, targetId), landed = counts || target.open ? landing(target, local(point), { exact, zoom, elbow }) : centred
  const edge = landed.snap === 'edge', at = edge || landed.snap === 'edge-point' ? Object.freeze(page(landed.point)) : null
  return { bindingTargetId: targetId, bindingPlaces: Object.freeze({ points: Object.freeze(edgePoints(target, zoom).map(({ point }) => Object.freeze(page(point)))), at, edge }) }
}
export function createTerminalBinding(context, shapeId, terminal, press, grip) {
  const { index, targets } = context, sample = input => ({ time: happenedAt(input), point: input.point }), pace = createPace(sample(press))
  const bindingAt = end => targets.records.bindingsFrom(shapeId).find(({ props }) => (props.terminal === terminal) === end)
  const original = bindingAt(true), beside = bindingAt(false)
  let bindingId = original?.id || null
  let { targetId: candidate, counts, since } = grip || { targetId: original?.toId ?? null, counts: Boolean(original?.props.isPrecise), since: null }
  let shown = noTarget
  const isElbow = () => index.getRecord(shapeId)?.props.kind === 'elbow'
  const matches = (a, b) => a.x === b.x && a.y === b.y
  const beyond = ({ x, y }) => ({ x: x + apart, y })
  function commands(point, input) {
    const { camera } = context.read(), elbow = isElbow(), target = bindingTargetAt(context, point, input, { camera, elbow }), { targetId } = target, exact = Boolean(input.altKey)
    pace.add(sample(input))
    if (candidate !== targetId) { candidate = targetId; counts = pace.speed <= slow; since = null }
    since ??= input.time
    counts ||= input.time - since >= dwell
    const existing = targets.records.bindingsFrom(shapeId).filter(b => b.props.terminal === terminal), other = bindingAt(false), shared = targetId && other?.toId === targetId
    const isPrecise = Boolean(exact || target.open || counts || shared && other.props.isPrecise)
    const { anchor, snap } = targetId && isPrecise ? landing(target, connectionCoordinates(index, targetId).local(point), { exact, zoom: camera.z, elbow }) : centred
    shown = targetShown(context, target, point, { exact, counts: isPrecise, zoom: camera.z, elbow })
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
  // Pressed and not dragged yet: what it is on, and where if that counted, whether it
  // is going to or not. An end that is not held on to anything says nothing (L18, L19).
  function look(point, input) {
    const target = targetOf(context, refuses(input, context) ? null : candidate)
    return targetShown(context, target, point, { exact: input.altKey, counts: true, zoom: context.read().camera.z, elbow: isElbow() })
  }
  return { commands, look, get shown() { return shown }, get needsFrame() { return Boolean(candidate && !counts) } }
}
