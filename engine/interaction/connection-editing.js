import { getConnectionGeometry, screenToCanvas } from '../../renderer/geometry.js'
import { clamp, connectionCoordinates, constrainConnectionPoint, distance, linePoints, projectPath } from './connection-coordinates.js'
import { connectionMiddle, describeConnection } from './connection-handles.js'
import { captureBindingTargets, createTerminalBinding } from './connection-binding.js'
import { again } from './input.js'
import { hoveredPoint, pointUnder } from './point-handles.js'
import { holdsCommand } from './modifiers.js'
import { editError } from '../words.js'

// A connection gesture owns only its captured records. Runtime owns the
// transaction, revision conflict and undo. No routing or label session here.
// Legacy observations used isolated native offscreen pointers and public
// getShapeHandles/record readbacks (2026-11-26): a 400px horizontal arrow's
// middle pulled down 100px stores bend=100, without moving its origin.
// A label dragged to less than this many screen pixels along its arrow from the
// middle is put there, at any zoom and on arrows of every kind (legacy, J09).
const labelSnap = 10
export function createConnectionEditing(context) {
  const { session, index, targets, read, change } = context
  let gesture = null
  function cancel() {
    const active = gesture; gesture = null
    if (!active) return
    context.snapping.clear()
    if (session.state.get().isGestureActive && !session.state.get().isSubmitting) session.cancelGesture()
    change({ mode: 'idle', handleCursor: null, bindingTargetId: null, needsFrame: false })
  }
  function preview(input) {
    const g = gesture
    if (!g || input.pointerId !== g.pointerId) return
    if (!session.state.get().isGestureActive || !g.coordinates.parentsMatch() || !g.targetsMatch()
      || JSON.stringify(index.getRecord(g.shape.id)) !== g.expected || JSON.stringify(targets.records.bindingsFrom(g.shape.id)) !== g.bindings) {
      throw editError('changed.connection', [], { code: 'conflict' })
    }
    g.lastInput = input
    // Held still, the point is dragged, even with Command (legacy N23-N26).
    if (input.longPress) Object.assign(g, { moved: true, brushes: false })
    g.moved ||= distance(input.point, g.screen) > 4
    if (!g.moved) return
    if (g.brushes) { gesture = null; session.cancelGesture(); context.brushFrom(g.press, input); return }
    const page = screenToCanvas(input.point, read().camera), point = g.coordinates.local(page)
    const props = {}, commands = [], handle = g.handle
    context.snapping.clear()
    if (g.shape.type === 'line') {
      const sorted = linePoints(g.shape), position = sorted.findIndex(p => p.id === handle.id)
      const origin = position > 0 ? sorted[position - 1] : sorted[1]
      const excluded = handle.kind === 'create' ? sorted.filter(p => p.index < handle.id).slice(-1).concat(sorted.filter(p => p.index > handle.id).slice(0, 1)).map(p => p.id) : sorted.filter((p, i) => Math.abs(i - position) <= 1).map(p => p.id)
      const snapped = context.snapping.controlPoint(g.shape, constrainConnectionPoint(origin, point, input.shiftKey), excluded, input, handle.kind === 'create' ? null : handle.id)
      props.points = { ...g.shape.props.points, [handle.id]: { id: handle.id, index: handle.index || g.shape.props.points[handle.id].index, ...snapped } }
    } else if (handle.kind === 'vertex') {
      const opposite = g.geometry.terminals[handle.id === 'start' ? 'end' : 'start']
      const snapped = context.snapping.controlPoint(g.shape, constrainConnectionPoint(opposite, point, input.shiftKey), [], input)
      commands.push(...g.binding.commands(g.coordinates.page(snapped), input))
      props[handle.id] = snapped
    } else if (handle.kind === 'bend') {
      const { start, end } = g.geometry.terminals, dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1
      props.bend = (g.shape.props.bend || 0) + ((point.x - g.local.x) * -dy + (point.y - g.local.y) * dx) / length
    } else if (handle.kind === 'elbow') {
      // Invert the EXISTING route at its two limit settings. Native unbound
      // m arrow dx400: moving the middle 50px gives .6356852103120759.
      // Bound routes which ignore midpoint remain unchanged.
      const at = value => connectionMiddle(getConnectionGeometry({ ...g.shape, props: { ...g.shape.props, elbowMidPoint: value } }, targets.records), 'elbow')
      const a = at(0), b = at(1), dx = b.x - a.x, dy = b.y - a.y, denominator = dx * dx + dy * dy
      props.elbowMidPoint = denominator ? clamp((g.shape.props.elbowMidPoint ?? .5) + ((point.x - g.local.x) * dx + (point.y - g.local.y) * dy) / denominator) : g.shape.props.elbowMidPoint
    } else {
      const { path, label: { center } } = g.geometry, { position } = projectPath(path, { x: center.x + point.x - g.local.x, y: center.y + point.y - g.local.y })
      props.labelPosition = Math.abs(position - .5) * path.length * read().camera.z < labelSnap ? .5 : position
    }
    commands.push({ type: 'update', id: g.shape.id, changes: { props } })
    session.preview(commands)
    g.expected = JSON.stringify(index.getRecord(g.shape.id)); g.bindings = JSON.stringify(targets.records.bindingsFrom(g.shape.id))
    g.targetsMatch = captureBindingTargets(context, g.shape.id, g.targetsMatch)
    change({ mode: 'dragging', handleCursor: 'grabbing', ...g.binding?.shown })
  }
  // The point of the selected arrow or line under a press, if any.
  function pointAt(input) {
    const state = read(), overlay = describeConnection(context, state)
    if (!overlay || state.textEditing || state.croppingId || state.temporaryTool || input.button !== 0) return null
    const handle = pointUnder(overlay.handles, input, state.camera, context.handleMetrics)
    return handle ? { id: overlay.id, page: screenToCanvas(input.point, state.camera), handle } : null
  }
  function candidate(input) {
    if (gesture) return true
    // Option held at the press copies the whole arrow or line (select takes it, see
    // pointOwner); Option pressed once dragging keeps dragging the point (legacy N21).
    if (input.type !== 'pointer_down' || input.afterText || input.altKey) return null
    const point = pointAt(input)
    return point && describeGrip(point.id, point.page, point.handle)
  }
  function describeGrip(id, page, handle) {
    const shape = index.getRecord(id), coordinates = connectionCoordinates(index, id)
    return { shape, coordinates, local: coordinates.local(page), geometry: getConnectionGeometry(shape, targets.records), handle }
  }
  function start(input, picked, brushes) {
    if (!picked) return false
    const { shape, coordinates, local, geometry, handle } = picked
    session.beginGesture()
    gesture = { press: input, brushes, pointerId: input.pointerId, screen: input.point, local, handle, shape, geometry, coordinates, moved: false,
      expected: JSON.stringify(shape), bindings: JSON.stringify(targets.records.bindingsFrom(shape.id)),
      targetsMatch: captureBindingTargets(context, shape.id),
      binding: shape.type === 'arrow' && handle.kind === 'vertex' ? createTerminalBinding(context, shape.id, handle.id, input) : null }
    change({ mode: 'pointing', handleCursor: 'grabbing', ...gesture.binding?.look(screenToCanvas(input.point, read().camera), input) })
    return true
  }
  function up(input) {
    preview(input)
    if (!gesture) return
    const current = gesture; gesture = null; context.snapping.clear()
    change({ mode: 'idle', handleCursor: null })
    if (current.moved) return session.commitGesture()
    session.cancelGesture()
    if (input.clickCount !== 2) return
    if (current.shape.type === 'line') return context.doubleClick.at(input)
    if (current.handle.kind === 'vertex') {
      // E22 inventory contract. Native + CDP observations entered text
      // editing instead; no reliable legacy cap-cycling positive was found.
      const key = current.handle.id === 'start' ? 'arrowheadStart' : 'arrowheadEnd'
      session.beginGesture(); session.preview([{ type: 'update', id: current.shape.id, changes: { props: { [key]: current.shape.props[key] === 'none' ? 'arrow' : 'none' } } }])
      return session.commitGesture()
    }
    return context.textEditing.begin(current.shape.id)
  }
  // Pressed or under the mouse a point has a halo; one a line could get is only
  // drawn then, unless there is a finger, which is over nothing until it presses.
  function describe(state, pointer) {
    const item = describeConnection(context, state)
    if (!item) return null
    const activeId = gesture ? gesture.handle.id : hoveredPoint(item.handles, pointer, state.camera, context.handleMetrics)?.id
    return { ...item, ...(item.handles.some(handle => handle.id === activeId) && { activeId }), handles: item.handles.map(handle => handle.kind === 'create' && !item.touch && handle.id !== activeId ? { ...handle, hidden: true } : handle) }
  }
  // Taken over from the select tool, which saw the press and the first move.
  function dragLabel(press, id, input) {
    change({ selectedIds: [id], focusedGroupId: targets.scopeFor(id, id) })
    start(press, describeGrip(id, screenToCanvas(press.point, read().camera), { id: 'label', kind: 'label' }), false)
    preview(input)
  }
  return { cancel, candidate, describe, dragLabel, pointOwner: input => pointAt(input)?.id ?? null, get pressed() { return gesture !== null }, refreshSnapping:()=>{if(gesture?.lastInput)preview(gesture.lastInput)}, applyChanges: changes => gesture?.targetsMatch.apply(changes),
    get needsFrame() { return Boolean(gesture?.moved && gesture.binding?.needsFrame) },
    handle(input, picked) {
      if (input.type === 'pointer_down' && !gesture) return { handled: start(input, picked, holdsCommand(input, context)) }
      if (!gesture) return { handled: false }
      if (input.type === 'key_down' && input.key === 'Escape' || input.type === 'pointer_cancel' && input.pointerId === gesture.pointerId) { cancel(); return { handled: true } }
      if (input.type === 'frame') { if (gesture.lastInput) preview(again(gesture.lastInput, input.time)); return { handled: true } }
      if (input.type.startsWith('key_')) {
        const { shiftKey, altKey, ctrlKey, metaKey } = input
        if (gesture.lastInput) preview(again(gesture.lastInput, input.time, { shiftKey, altKey, ctrlKey, metaKey }))
        return { handled: true }
      }
      if (input.type === 'pointer_move' && input.pointerId === gesture.pointerId) { preview(input); return { handled: true } }
      if (input.type === 'pointer_up' && input.pointerId === gesture.pointerId) return { handled: true, result: up(input) }
      return { handled: input.type.startsWith('pointer_') }
    },
  }
}
