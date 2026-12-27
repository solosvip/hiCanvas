import { screenToCanvas } from '../../renderer/geometry.js'
import { createBrush } from './brush.js'
import { createHandleGesture } from './handle-gesture.js'
import { hitSelectionHandle, inSelectionBox, selectionHandleCursor } from './selection-handles.js'
import { connectionCoordinates } from './connection-coordinates.js'
import { isTouch } from './point-handles.js'
import { matchesCanvasShortcut } from './shortcuts.js'
import { holdsCommand } from './modifiers.js'
import { createFrameDrag } from './frame-interaction.js'
import { editError } from '../words.js'

// Screen CSS pixels, independent of zoom. 2026-11-25 对照运行中的旧版逐帧观察。
const threshold = 4
// Pressing, isolated legacy with native input, 2026-11-30 (H02, H03, H07-H11). What
// is under the pointer is selected at once, except where the selection is held: on
// a selected object or on something in a selected frame or group; inside a selected
// frame or unfilled shape; anywhere in the box of several objects, also on a third
// one in it; on nothing in the box of a single one, unless it is a line or an arrow.
// Dragging then moves the selection as it is, and only a click turns to what was
// under the pointer: that object alone, or with Shift added or taken away.
// A click on nothing takes the unfilled shape whose label is there, else the frame
// or shape whose inside it was, else lets the selection go.
// Clicking what is selected (isolated legacy, 2026-12-01, J01-J12): on the words of
// the only selected object, or where they would be, the click edits them, judged by
// where it is released; not with Shift, Ctrl or Cmd. In a selected group it selects
// the member, or the group in it, that is there. On a member's link it only opens.
// While words are edited (J15-J20): nothing is there to be grabbed, so that a press
// on a handle moves the object. A click on the words of any object, or where they
// would be, also one in a group, edits those, judged by where it is pressed and with
// whatever keys are held but Ctrl; dragged, that object moves. Over what is written
// the cursor is that of text.
// With Command (J22-J28) the press selects nothing: a click adds or takes away as
// with Shift, and a drag selects by a box, from handles and points as well, from a
// handle at once. What is held as the press begins decides between box and moving.
// Dragging an arrow by its words moves them along it, selected or not, in a group
// or not; on purpose also when the first move is already past them.

export function createSelectionTool(context) {
  const { session, index, targets, pick, handleMetrics, read, change, report } = context
  const handles = createHandleGesture(context)
  let gesture = null
  function cancel() {
    context.snapping.clear()
    handles.cancel()
    if (!gesture) return
    const previous = gesture; gesture = null
    if (previous.made && session.state.get().isGestureActive) {
      change({ mode: 'idle', marquee: null, needsFrame: false, selectedIds: [previous.made], handleCursor: null })
      return session.commitGesture().catch(report)
    }
    if (session.state.get().isGestureActive) session.cancelGesture()
    if (previous.cloned) previous.restoreDuplicate()
    change({ mode: 'idle', marquee: null, scribble: null, needsFrame: false, selectedIds: previous.base, ...(previous.kind === 'dragging' && { handleCursor: null }), ...(previous.brush && previous.base.length && { focusedGroupId: targets.commonScope(previous.base) }) })
  }
  function captureRecords(starts) {
    const expected = new Map()
    for (const start of starts) for (let r = index.getRecord(start.id); r?.typeName === 'shape'; r = index.getRecord(r.parentId)) expected.set(r.id, JSON.stringify(r))
    return expected
  }
  function down(input) {
    if (gesture || handles.active || session.state.get().isBlocked || ![0, 2].includes(input.button)) return
    const state = read(), start = screenToCanvas(input.point, state.camera), overlay = state.overlays.find(o => o.kind === 'selection')
    if (input.button === 2) return menu(start, state, overlay)
    const command = holdsCommand(input, context)
    const handle = !input.afterText && hitSelectionHandle(overlay, start, state.camera.z, handleMetrics, isTouch(input))
    if (handle && command && !cropsFrame(handle, state)) { brush(input); return move(input) }
    if (handle) return handles.begin(input, handle, { ...overlay.bounds, rotation: overlay.rotation })
    // Option held on a point of the selected arrow or line takes that arrow or line, to be
    // copied, even where the point is inside what it is bound to (legacy N21). Selected,
    // it is in the scope already. Pressed to stop writing, there were no points (J14-J17).
    const owner = input.altKey && !input.afterText && context.connections.pointOwner(input)
    const found = owner ? { id: owner, object: owner, focusedGroupId: state.focusedGroupId } : pick.at(start, state), { object } = found
    const words = input.afterText && !input.ctrlKey && context.textEditing.canBegin(object) && pick.words(object, start)
    // What a plain press lands on may be locked (#981). A press that lands only on locked
    // shapes is one on nothing: dragging from it draws a marquee, and a click there does not
    // re-choose what is already chosen.
    const locked = Boolean(found.id) && !targets.isSelectable(found.id)
    const picked = words ? { id: object, object, focusedGroupId: targets.scopeFor(object, object) } : found, hit = locked ? null : picked.id, before = words ? [] : state.selectedIds
    const inside = hit ? null : pick.selected(start, state), boxed = inBox(start, state, overlay)
    const held = hit ? isWithin(hit, before) || before.length > 1 && boxed : boxed
    const brushes = command && !words, chosen = Boolean(hit) && !held && !brushes
    session.beginGesture()
    const label = hit && targets.isSelectable(hit) && index.getRecord(picked.object).type === 'arrow' && pick.words(picked.object, start) ? picked.object : null
    gesture = { picked, words, label, chosen, press: input, lastInput: input, kind: 'pointing', pointerId: input.pointerId, startScreen: input.point, start, before, scope: brushes ? state.focusedGroupId : picked.focusedGroupId, hit, inside, locked, moves: brushes ? held && !hit && !inside : Boolean(hit) || held }
    gesture.answerDue = session.state.get().queued > 0
    let selectedIds = before
    if (chosen) selectedIds = input.shiftKey ? [...before, hit] : [hit]
    if (!held && !hit && !input.shiftKey && !brushes) selectedIds = []
    change({ mode: 'pointing', focusedGroupId: held ? state.focusedGroupId : gesture.scope, selectedIds, hoveredId: input.pointerType === 'touch' ? null : before.includes(hit) ? picked.object : hit, lastError: null })
    prepare(selectedIds)
    gesture.restoreDuplicate = context.duplicates.checkpoint()
  }
  // What a drag of the gesture moves. Keep local origins for ordinary drags and page
  // origins across containers.
  function prepare(selectedIds) {
    const selected = new Set(selectedIds)
    gesture.base = selectedIds
    gesture.starts = selectedIds.filter(id => {
      for (let r = index.getRecord(index.getRecord(id)?.parentId); r?.typeName === 'shape'; r = index.getRecord(r.parentId)) if (selected.has(r.id)) return false
      return targets.isSelectable(id)
    }).map(id => { const r = index.getRecord(id); return { id, parentId: r.parentId, x: r.x, y: r.y, bounds: index.getBounds(id), page: connectionCoordinates(index, id).page({ x: 0, y: 0 }) } })
    gesture.frames = createFrameDrag(context, gesture.starts)
    gesture.expected = captureRecords(gesture.starts)
  }
  const isWithin = (id, ids) => targets.lineage(id).some(record => ids.includes(record.id))
  function take(id) {
    if (!gesture.before.length) change({ selectedIds: [id], focusedGroupId: gesture.picked.focusedGroupId })
    gesture.moves = true; prepare(gesture.before.length ? gesture.before : [id])
  }
  const inBox = (point, { selectedIds }, overlay) => inSelectionBox(overlay, point) && !(selectedIds.length === 1 && ['line', 'arrow'].includes(index.getRecord(selectedIds[0])?.type))
  // Pressing the right button on the selection keeps it for the menu. Elsewhere it chooses what it
  // is on, for the menu, what is locked as well (#482).
  function menu(point, state, overlay) {
    if (state.textEditing || inBox(point, state, overlay)) return
    const { id, focusedGroupId } = pick.menu(point, state)
    if (id && state.selectedIds.includes(id)) return
    change({ selectedIds: id ? [id] : [], focusedGroupId: id ? focusedGroupId : targets.pageId, menuChoice: true, lastError: null })
  }
  // With Command only the empty place in the box of several objects or of a group is
  // dragged; frames are the one thing it reaches a handle of, to crop them (#135).
  const cropsFrame = (handle, { selectedIds: [id, other] }) => !other && handle.kind === 'resize' && index.getRecord(id).type === 'frame'
  // A note pulled out of the dot of another (#292): made at once and dragged as the
  // one selected object, though Option makes no copy of it. Let go, its words are
  // edited, and making, moving and the first words are undone together; Escape
  // leaves it where it is, selected (legacy N08-N10, 2026-12-01).
  function carry(press, commands, id) {
    session.beginGesture(); session.preview(commands)
    const record = index.getRecord(id)
    gesture = { press, lastInput: press, kind: 'pointing', pointerId: press.pointerId, startScreen: press.point, start: screenToCanvas(press.point, read().camera), before: [id], base: [id], moves: true, made: id, restoreDuplicate() {} }
    gesture.starts = [{ id, parentId: record.parentId, x: record.x, y: record.y, bounds: index.getBounds(id), page: connectionCoordinates(index, id).page({ x: 0, y: 0 }) }]
    gesture.frames = createFrameDrag(context, gesture.starts)
    gesture.expected = captureRecords(gesture.starts)
    change({ mode: 'pointing', selectedIds: [id], hoveredId: null, lastError: null })
  }
  const keep = id => context.textEditing.adopt(id) || session.commitGesture().catch(error => { report(error); throw error })
  function brush(press) {
    const { selectedIds, focusedGroupId, camera } = read()
    session.beginGesture()
    gesture = { kind: 'brush', pointerId: press.pointerId, start: screenToCanvas(press.point, camera), base: selectedIds, scope: focusedGroupId }
  }
  // Where a click ends that did not become a drag: what counts are the keys held when
  // it is released, unless the press has selected already.
  function clicked({ start, before, chosen, press, picked: pressed, inside }, input) {
    const additive = chosen ? press.shiftKey : input.shiftKey || holdsCommand(input, context)
    const picked = pressed.id ? pressed : pick.label(start, read()), id = picked.id || inside
    if (picked.id && before.includes(picked.id) && index.getRecord(picked.id).type === 'group') {
      const others = additive ? before.filter(other => other !== picked.id) : []
      return { selectedIds: [...others, targets.target(picked.object, picked.id)], focusedGroupId: others.length ? read().focusedGroupId : picked.id }
    }
    const focusedGroupId = picked.id ? picked.focusedGroupId : id || additive ? read().focusedGroupId : targets.pageId
    if (!additive) return { selectedIds: id ? [id] : [], focusedGroupId }
    if (!id) return { focusedGroupId }
    return { selectedIds: before.includes(id) ? before.filter(other => other !== id) : [...before.filter(other => !isWithin(id, [other]) && !isWithin(other, [id])), id], focusedGroupId }
  }
  // A finger rests on nothing: touch input never hovers.
  function hoverAt(input, state, overlay) {
    if (context.pointAt(input)) return { handle: null, point: true, hoveredId: null }
    const point = screenToCanvas(input.point, state.camera), handle = hitSelectionHandle(overlay, point, state.camera.z, handleMetrics, isTouch(input))
    const { object } = state.textEditing ? pick.at(point, state) : {}
    return { handle, text: Boolean(object) && pick.written(object, point), hoveredId: handle || input.pointerType === 'touch' ? null : pick.hover(point, state) }
  }
  function move(input) {
    const state = read(), point = screenToCanvas(input.point, state.camera)
    if (!gesture) {
      const overlay = state.overlays.find(o => o.kind === 'selection'), { handle, text, point: onPoint, hoveredId } = hoverAt(input, state, overlay)
      change({ hoveredId, ...handle ? selectionHandleCursor(handle, overlay?.rotation || 0) : { handleCursor: onPoint ? 'grab' : context.textLinks.at(input.point) ? 'pointer' : text ? 'text' : null } }); return
    }
    if (input.pointerId !== gesture.pointerId) return
    if (gesture.kind === 'pointing' && Math.hypot(input.point.x - gesture.startScreen.x, input.point.y - gesture.startScreen.y) <= threshold) {
      // Held still, what a drag would move is dragged: with Command what is selected, or
      // what is pressed if nothing is; an arrow's words move the arrow (legacy N23-N29).
      // A press on nothing stays a press. One that lands only on locked shapes is one on
      // nothing too (#981): it stays a press until the pointer moves past the threshold.
      if (!input.longPress || !gesture.moves && !gesture.hit && !gesture.inside && !gesture.locked) return
      // A press that lands only on locked shapes has no hit to take: it stays a press,
      // and a drag from it draws a marquee (#981).
      if (gesture.locked && !gesture.moves) gesture.locked = false
      else if (!gesture.moves) take(gesture.hit)
      gesture.label = null
    }
    if (gesture.label && !holdsCommand(input, context)) {
      const { label, press } = gesture
      gesture = null; session.cancelGesture()
      return context.connections.dragLabel(press, label, input)
    }
    if (gesture.label) Object.assign(gesture, { label: null, moves: false, base: [...new Set([...gesture.base, gesture.label])] })
    if (!gesture.moves) {
      gesture.lastInput = input
      gesture.kind = 'brush'
      gesture.brush ||= createBrush(context, gesture)
      return change(gesture.brush.move(input, point))
    }
    // A refresh before the first preview has no runtime diff to conflict with.
    // Verify only captured targets/ancestors before using their old start poses;
    // unrelated remote records may change without cancelling this gesture.
    const altered = () => [...gesture.expected].some(([id, value]) => JSON.stringify(index.getRecord(id)) !== value)
    // Pressed while an earlier move was still being saved, and that move given up since: nothing is
    // dragged yet, so this drag starts from where things are now (#827).
    const left = gesture.kind === 'pointing' && gesture.answerDue && altered() ? gesture.base.filter(id => index.getRecord(id)) : []
    if (left.length) prepare(left)
    if (!session.state.get().isGestureActive || altered()) {
      throw editError('changed.drag', [], { code: 'conflict' })
    }
    gesture.kind = 'dragging'
    let delta = { x: point.x - gesture.start.x, y: point.y - gesture.start.y }
    // Legacy native Shift toggles live and can change dominant axis mid-drag.
    if (input.shiftKey) delta[Math.abs(delta.x) > Math.abs(delta.y) ? 'y' : 'x'] = 0
    delta = context.snapping.move(gesture.starts, delta, input)
    gesture.lastInput = input
    // 2026-11-26 isolated legacy native drag: (50,30), Alt down restores the
    // originals and selects copies at that delta; release returns to moving
    // originals. Retoggling allocates new IDs, Escape removes all previews,
    // one undo reverses the whole gesture. Alt-copy (70,40) seeds Mod+D too.
    const updates = (starts, offset) => starts.map(start => {
      if (index.getRecord(start.id).parentId === start.parentId) {
        const local = index.parentDelta(start.id, offset)
        return { type: 'update', id: start.id, changes: { x: start.x + local.x, y: start.y + local.y } }
      }
      const local = connectionCoordinates(index, index.getRecord(start.id).parentId).local({ x: start.page.x + offset.x, y: start.page.y + offset.y })
      return { type: 'update', id: start.id, changes: local }
    })
    if (input.altKey && !gesture.copy && !gesture.made) {
      gesture.frames.reset()
      const preview = gesture.frames.preview([{ type: 'duplicate_shapes', ids: gesture.base, offset: delta }])
      const idMap = preview.results.at(-1).idMap
      gesture.copy = { idMap, starts: gesture.starts.map(start => ({ ...start, id: idMap[start.id] })) }
      gesture.cloned = true
      change({ selectedIds: gesture.base.map(id => idMap[id]) })
    } else if (!input.altKey && gesture.copy) {
      gesture.frames.reset()
      gesture.frames.preview(updates(gesture.starts, delta))
      gesture.copy = null
      gesture.restoreDuplicate()
      change({ selectedIds: gesture.base })
    } else {
      const commands = updates(gesture.copy?.starts || gesture.starts, delta)
      if (commands.length) gesture.frames.preview(commands)
    }
    const dropFrameId = gesture.frames.contain(gesture.copy?.starts || gesture.starts, point)
    gesture.delta = delta
    gesture.expected = captureRecords([...gesture.starts, ...(gesture.copy?.starts || [])])
    // What is dragged shows the move cursor until it is let go (isolated legacy C14).
    change({ mode: 'dragging', dropFrameId, handleCursor: 'move' })
  }
  function up(input) {
    if (!gesture || input.pointerId !== gesture.pointerId) return
    const previous = gesture
    // Pointerup can carry the last coalesced position even without a move frame.
    move(input)
    if (!gesture) return context.connections.handle(input).result
    gesture = null
    context.snapping.clear()
    const click = previous.kind === 'pointing', { before } = previous
    change({ mode: 'idle', marquee: null, scribble: null, needsFrame: false, ...(previous.kind === 'dragging' && { handleCursor: null }), ...(click && clicked(previous, input)) })
    const followed = click && context.textLinks.open(input)
    if (previous.made && session.state.get().isGestureActive) return keep(previous.made)
    const left = read().selectedIds
    if (previous.kind === 'dragging' && session.state.get().isGestureActive) return previous.frames.commit(previous.copy?.starts || previous.starts).then(reply => {
      if (previous.copy) context.duplicates.remember(previous.base, previous.copy.idMap, previous.delta)
      return reply
    }).catch(error => {
      // The copies are gone: the originals are chosen again, unless something else has been since.
      if (previous.cloned) { previous.restoreDuplicate(); if (read().selectedIds.every(id => left.includes(id))) change({ selectedIds: previous.base }) }
      report(error); throw error
    })
    if (session.state.get().isGestureActive) session.cancelGesture()
    if (click && input.clickCount === 2 && !holdsCommand(input, context)) return context.doubleClick.at(input)
    const { selectedIds: [id], camera } = read()
    if (!click || followed) return
    if (previous.words) return context.textEditing.begin(id, false, input.point)
    if (input.shiftKey || input.ctrlKey || input.metaKey) return
    if (before.length === 1 && before[0] === id && pick.words(id, screenToCanvas(input.point, camera))) return context.textEditing.begin(id, false, input.point)
  }
  return { cancel, brush, carry, get handlePressed() { return Boolean(handles.active) }, hoverAt, refreshSnapping() { if(handles.active)handles.refreshSnapping();else if(gesture?.kind==='dragging')move(gesture.lastInput) }, get needsFrame() { return Boolean(gesture?.brush?.needsFrame) }, frame(time) { const scribble = gesture?.brush?.frame(time); if (scribble) change({ scribble }) }, dispatch(input) {
    if (handles.active) return handles.dispatch(input)
    if (gesture?.lastInput && matchesCanvasShortcut('selection-modifiers', input)) return move({ ...gesture.lastInput, ...input, type: 'pointer_move', point: gesture.lastInput.point, pointerId: gesture.pointerId })
    if (input.type === 'pointer_down') return down(input)
    if (input.type === 'pointer_move') return move(input)
    if (input.type === 'pointer_up') return up(input)
    if (input.type === 'pointer_cancel' && (input.pointerId === gesture?.pointerId || !gesture)) return cancel()
    if (input.type === 'key_down' && input.key === 'Escape') return cancel()
  } }
}
