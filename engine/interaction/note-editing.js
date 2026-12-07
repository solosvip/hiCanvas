import { screenToCanvas } from '../../renderer/geometry.js'
import { adjacentNote, noteCentredAt, noteGeometry, noteIsRtl } from './note-geometry.js'
import { canvasOwnsFocus } from './keyboard-input.js'
import { hoveredPoint, pointUnder } from './point-handles.js'
import { holdsCommand } from './modifiers.js'
import { editError } from '../words.js'

export function createNoteEditing(context, editing) {
  const { index, targets, read, change, session } = context
  let pressed = null, continuing = false, disposed = false, generation = 0
  // 2026-12-01, the legacy overlay canvas read back: half a dot of 3 px outside the
  // middle of each side, on a note under about 96 screen px only below it (90 px had
  // the one, 100 px all four), at any zoom; a halo within 12 px, as around the points
  // of a connection. None for a finger.
  const allSides = 96
  function points(shape, state) {
    const { w, h, handles } = noteGeometry(index, shape)
    return handles.filter(handle => (handle.id === 'bottom' || Math.min(w, h) * state.camera.z >= allSides) && index.isPointVisible(shape.id, handle))
  }
  function describe(state, pointer) {
    if (state.toolId !== 'select' || state.temporaryTool || !canvasOwnsFocus(state.inputContext) || state.inputContext.isComposing || state.textEditing || state.croppingId || state.selectedIds.length !== 1 || state.isCoarsePointer || !['idle', 'pointing'].includes(state.mode)) return null
    const shape = index.getRecord(state.selectedIds[0])
    if (shape?.type !== 'note') return null
    const handles = points(shape, state), activeId = pressed ? pressed.direction : hoveredPoint(handles, pointer, state.camera, context.handleMetrics)?.id
    return { kind: 'note', id: shape.id, bounds: { x: 0, y: 0, w: 0, h: 0 }, ...(activeId && { activeId }), handles }
  }
  function hit(input) {
    const overlay = describe(read())
    if (!overlay || !input.point) return null
    const handle = pointUnder(overlay.handles, input, read().camera, context.handleMetrics)
    return handle && { id: overlay.id, direction: handle.id }
  }
  async function continueEditing(direction) {
    if (continuing || session.state.get().isSubmitting) return false
    const source = index.getRecord(read().textEditing?.id)
    if (source?.type !== 'note' || !targets.isSelectable(source.id)) return false
    const id = `shape:${globalThis.crypto.randomUUID()}`
    let adjacent
    const intent = generation
    continuing = true
    try {
      // Source-only position/parent refreshes are valid text merges. Rebuild
      // the neighbour plan after each bounded replay, never reuse stale poses.
      const result = await editing.finish(() => {
        const latest = index.getRecord(source.id)
        if (!latest || !targets.isSelectable(latest.id)) throw editError('changed.noteSource', [], { code: 'interaction' })
        adjacent = adjacentNote(context, latest, direction, id)
        return adjacent.commands
      })
      if (result && !disposed && generation === intent && !read().textEditing && read().inputContext.owner === 'canvas' && editing.canBegin(adjacent.id)) editing.begin(adjacent.id)
      return result
    } finally { continuing = false }
  }
  function beforeKeyboard(input) {
    const state = read()
    if (!state.textEditing || state.textEditing.kind !== 'note' || state.inputContext.owner !== 'text-editing' || state.inputContext.isComposing || input.isComposing || input.keyCode === 229 || input.altKey) return { handled: false }
    const horizontal = input.key === 'Tab' && !input.metaKey && !input.ctrlKey
    const vertical = input.key === 'Enter' && (input.metaKey || input.ctrlKey)
    if (!horizontal && !vertical) return { handled: false }
    const reverse = horizontal ? Boolean(input.shiftKey) !== Boolean(noteIsRtl(state.textEditing.content)) : input.shiftKey
    const direction = horizontal ? reverse ? 'left' : 'right' : reverse ? 'top' : 'bottom'
    return { handled: true, result: input.type === 'key_down' && !input.repeat ? continueEditing(direction) : true }
  }
  const far = ({ point }) => Math.hypot(point.x - pressed.press.point.x, point.y - pressed.press.point.y) > 4
  function handle(input) {
    if (input.type === 'pointer_down' && input.button === 0) {
      const target = hit(input)
      if (!target) return { handled: false }
      pressed = { ...target, press: input, brushes: holdsCommand(input, context), expected: JSON.stringify(index.getRecord(target.id)) }
      change({ hoveredId: null })
      return { handled: true }
    }
    if (!pressed) return { handled: false }
    if (input.type === 'pointer_cancel' || input.type === 'key_down' && input.key === 'Escape') { pressed = null; change({ mode: 'idle' }); return { handled: true } }
    if (input.pointerId !== pressed.press.pointerId) return { handled: false }
    if (pressed.brushes && far(input)) {
      const { press } = pressed
      pressed = null
      context.brushFrom(press, input)
      return { handled: true }
    }
    // Past 4 px, or held still for half a second, a new note is made under the pointer and
    // dragged on (legacy N08-N10, N23, #292).
    if (['pointer_move', 'pointer_up'].includes(input.type) && (far(input) || input.longPress)) {
      const { id, press, expected } = pressed, source = index.getRecord(id), made = `shape:${globalThis.crypto.randomUUID()}`
      pressed = null
      if (JSON.stringify(source) !== expected || !targets.isSelectable(id)) return { handled: true }
      context.carryFrom(press, input, noteCentredAt(context, source, screenToCanvas(press.point, read().camera), made), made)
      return { handled: true }
    }
    if (input.type === 'pointer_up') {
      const previous = pressed; pressed = null
      if (JSON.stringify(index.getRecord(previous.id)) !== previous.expected) return { handled: true }
      const adjacent = adjacentNote(context, index.getRecord(previous.id), previous.direction)
      if (!adjacent.commands.length) return { handled: true, result: editing.begin(adjacent.id) }
      // Locked from elsewhere between the press and here, the new note cannot be written
      // in: nothing is made, and the gesture is closed again (#306).
      session.beginGesture(); session.preview(adjacent.commands)
      if (!editing.adopt(adjacent.id)) session.cancelGesture()
      return { handled: true }
    }
    return { handled: input.type === 'pointer_move' }
  }
  return { describe, beforeKeyboard, handle, candidate: input => pressed || input.type === 'pointer_down' && !input.afterText && !input.altKey && hit(input), cancel() { generation++; pressed = null }, dispose() { disposed = true; generation++; pressed = null } }
}
