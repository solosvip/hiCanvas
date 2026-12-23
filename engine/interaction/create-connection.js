import { getIndexAbove } from '@tldraw/utils'
import { screenToCanvas } from '../../renderer/geometry.js'
import { captureCreationParent } from './creation-parent.js'
import { connectionCoordinates, constrainConnectionPoint, distance, linePoints } from './connection-coordinates.js'
import { bindingTargetAt, captureBindingTargets, createTerminalBinding, noTarget, targetShown } from './connection-binding.js'
import { again } from './input.js'
import { isTouch } from './point-handles.js'
import { styledCreation } from './style-definitions.js'
import { editError } from '../words.js'

// Where an arrow starts on an object, the place counts if the tool has been over it for
// 600 ms, moving or not, or pressed there for 320 before it is dragged (L10).
const rest = 600
const held = (a, b) => ({ altKey: a.altKey || b.altKey, ctrlKey: a.ctrlKey || b.ctrlKey, metaKey: a.metaKey || b.metaKey })
export const createArrowTool = context => createConnectionTool(context, 'arrow')
export const createLineTool = context => createConnectionTool(context, 'line')

function createConnectionTool(context, type) {
  const { session, index, read, change, report } = context
  const isElbow = () => context.creationStyles(type).props.kind === 'elbow'
  let gesture = null, source = context.creation.takeSource(type), continuation = null, over = null
  function cancel() {
    const current = gesture; gesture = null
    if (current && session.state.get().isGestureActive) session.cancelGesture()
    if (current) change({ mode: 'idle', selectedIds: current.before, bindingTargetId: null, needsFrame: false })
    source = 'canvas'; context.creation.endToolbar()
  }
  function preview(input) {
    const g = gesture
    if (!g || input.pointerId !== g.pointerId) return
    if (!session.state.get().isGestureActive || !g.targetsMatch() || g.parent && !g.parent.matches() || g.coordinates && !g.coordinates.parentsMatch()
      || g.expected && JSON.stringify(index.getRecord(g.id)) !== g.expected || g.bindings !== JSON.stringify(context.targets.records.bindingsFrom(g.id))) {
      throw editError('changed.newConnection', [], { code: 'conflict' })
    }
    g.lastInput = input; g.moved ||= distance(input.point, g.screen) > 4
    const page = screenToCanvas(input.point, read().camera)
    let point = g.coordinates ? g.coordinates.local(page) : { x: page.x - g.point.x, y: page.y - g.point.y }
    point = constrainConnectionPoint(g.origin, point, input.shiftKey && !g.continuing)
    if (!g.moved && !g.continuing) point = { x: .1, y: .1 }
    const props = type === 'line' ? { points: { ...g.points, [g.endId]: { id: g.endId, index: g.endId, ...point } } } : { end: point }
    const commands = g.expected ? [{ type: 'update', id: g.id, changes: { props } }] : styledCreation({
      type: 'create_shape', id: g.id, shapeType: type, ...g.parent.pose(g.point), props,
    }, g.styles)
    // It holds on to things from when it is dragged; keys pressed before count for the
    // start, then or at the press (L14, L15). The end has to know what the start does:
    // they can be on the same object.
    if (type === 'arrow' && g.moved) {
      if (!g.started) session.preview([...commands.splice(0), ...g.startBinding.commands(g.point, { ...input, ...held(g.startInput, input) })])
      g.started = true
      commands.push(...g.endBinding.commands({ x: g.point.x + point.x, y: g.point.y + point.y }, input))
    }
    if (commands.length) session.preview(commands)
    g.expected = JSON.stringify(index.getRecord(g.id)); g.bindings = JSON.stringify(context.targets.records.bindingsFrom(g.id))
    g.targetsMatch = captureBindingTargets(context, g.id, g.targetsMatch)
    change({ selectedIds: [g.id], mode: g.moved ? 'dragging' : 'pointing', ...!g.endBinding ? noTarget : g.started ? g.endBinding.shown : g.startBinding.look(g.point, input) })
  }
  // Before anything is pressed, what an arrow would start on. A finger is over nothing.
  function hoverAt(input, state) {
    if (type !== 'arrow' || isTouch(input)) return {}
    const elbow = isElbow(), point = screenToCanvas(input.point, state.camera), target = bindingTargetAt(context, point, input, { camera: state.camera, elbow }), { targetId } = target
    if (over?.targetId !== targetId) over = { targetId, since: input.time }
    over.input = input; over.waits = Boolean(elbow && targetId && input.time - over.since < rest)
    return targetShown(context, target, point, { exact: input.altKey, counts: !over.waits, zoom: state.camera.z, elbow })
  }
  function hover(input) { change({ bindingTargetId: null, ...hoverAt(input, read()) }) }
  function down(input) {
    if (input.button !== 0 || gesture) return
    const last = continuation && index.getRecord(continuation.id), continuing = type === 'line' && input.shiftKey && last?.type === 'line' && context.targets.isSelectable(last.id)
    const point = screenToCanvas(input.point, read().camera), parent = continuing ? null : captureCreationParent(context, source === 'toolbar' ? null : point)
    const coordinates = continuing ? connectionCoordinates(index, last.id) : null
    const points = continuing ? linePoints(last) : []
    // Native Shift-click samples 3–32px from the last point all appended.
    // Only the initial tiny click seed is replaced, without its .1px drift.
    const replace = continuing && continuation.seed
    const origin = continuing ? points.at(replace ? -2 : -1) : { x: 0, y: 0 }, endId = continuing ? replace ? points.at(-1).id : getIndexAbove(points.at(-1).index) : 'a2'
    const id = continuing ? last.id : `shape:${globalThis.crypto.randomUUID()}`
    const start = type === 'arrow' ? bindingTargetAt(context, point, input, { camera: read().camera, elbow: isElbow() }).targetId : null, counts = !isTouch(input) && over?.targetId === start && input.time - over.since >= rest
    session.beginGesture()
    gesture = { id, pointerId: input.pointerId, point, screen: input.point, styles: continuing ? null : context.creationStyles(type), before: [...read().selectedIds], parent, coordinates, continuing, origin, endId,
      points: continuing ? last.props.points : { a1: { id: 'a1', index: 'a1', x: 0, y: 0 } },
      moved: false, expected: continuing ? JSON.stringify(last) : null, bindings: JSON.stringify(context.targets.records.bindingsFrom(id)),
      targetsMatch: captureBindingTargets(context, id),
      started: false, ...type === 'arrow' && { startBinding: createTerminalBinding(context, id, 'start', input, { targetId: start, counts, since: input.time }), endBinding: createTerminalBinding(context, id, 'end', input) }, startInput: input,
      generation: context.creation.generation() }
    preview(input)
    over = null
  }
  function up(input) {
    preview(input)
    const current = gesture
    // Native arrow clicks leave no record and keep the tool ready.
    if (type === 'arrow' && !current.moved) return cancel()
    if (source === 'toolbar' && (!current.moved || input.point.x < 0 || input.point.y < 0 || input.point.x >= read().viewport.w || input.point.y >= read().viewport.h)) return cancel()
    gesture = null; source = 'canvas'; context.creation.endToolbar()
    change({ mode: 'idle' })
    const saved = session.commitGesture()
    continuation = type === 'line' ? { id: current.id, seed: !current.continuing && !current.moved } : null
    const leaves = current.generation === context.creation.generation() && !read().creation.toolLocked
      && (type !== 'line' || current.moved && !current.continuing)
    const takeBack = leaves ? context.creation.leaving(type, context.returnToSelect) : null
    const left = read().selectedIds
    return saved.catch(error => {
      continuation = null
      takeBack?.()
      if (read().selectedIds.every(id => left.includes(id))) change({ selectedIds: current.before })
      report(error)
      throw error
    })
  }
  return { cancel, hoverAt, hoverEnd: () => { over = null }, applyChanges: changes => gesture?.targetsMatch.apply(changes), get needsFrame() { return gesture ? Boolean(gesture.moved && gesture.endBinding?.needsFrame) : Boolean(over?.waits) },
    frame(time) {
      if (gesture?.lastInput) preview(again(gesture.lastInput, time))
      else if (over?.waits && read().mode === 'idle' && time - over.since >= rest) hover(again(over.input, time))
    }, dispatch(input) {
    if (input.type === 'pointer_down') return down(input)
    if (input.type === 'pointer_move') return gesture ? preview(input) : hover(input)
    if (input.type === 'pointer_up' && input.pointerId === gesture?.pointerId) return up(input)
    if (input.type === 'pointer_cancel' && input.pointerId === gesture?.pointerId || input.type === 'key_down' && input.key === 'Escape') { const idle = !gesture; cancel(); if (idle) context.returnToSelect() }
    else if ((input.type.startsWith('key_') || input.type === 'frame') && gesture?.lastInput) {
      const { shiftKey, altKey, ctrlKey, metaKey } = input
      preview(again(gesture.lastInput, input.time, input.type.startsWith('key_') && { shiftKey, altKey, ctrlKey, metaKey }))
    }
  } }
}
