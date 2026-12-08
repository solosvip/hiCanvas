import { matchesCanvasShortcut } from './shortcuts.js'
import { screenToCanvas } from '../../renderer/geometry.js'
import { editableImage, imageCrop, imageSourceSize, imageCropZoom } from '../commands/crop-image.js'
import { describeSelection, fitCrop, fittedHandles, hitSelectionHandle, selectionHandleCursor } from './selection-handles.js'
import { createHandleGesture } from './handle-gesture.js'
import { isTouch } from './point-handles.js'
import { pointInFrame } from './selection-frame.js'
import { resizedImageCrop } from './crop-resize.js'
import { holdsCommand } from './modifiers.js'
import { editError, editFault } from '../words.js'

const dragging = new Set(['crop-resizing', 'crop-moving'])
// 2026-12-01, isolated legacy with native input (N03-N07). The frame is there while a
// handle or the picture is pressed, not while it is dragged; the rest of the picture
// shows through all the time. Turning works as on a selected object, from the press
// on without either of them, and leaves it cropped; two clicks there show all of the
// picture again. With Command only the corners and sides are taken.
// 2026-12-02, the same legacy (N31-N33, #301): a press outside the frame ends the crop
// and is then an ordinary press, a right press there changes nothing. Shift moves the
// picture along the screen axis it went further on. Command on a corner or side crops
// once and ends the crop on release, or on Escape. Panning the board keeps it.
// `requestFocus(target)` is the host's, asked to give the keys back to the board.
export function createImageCrop(context, requestFocus) {
  const { session, selection, targets, read, change, report, handleMetrics } = context
  const turn = createHandleGesture(context)
  let gesture = null
  const current = () => session.store.get(read().croppingId)
  function describe(state) {
    const shape = session.store.get(state.croppingId)
    if (shape?.type !== 'image' || !targets.isSelectable(shape.id) || turn.active) return null
    const bare = dragging.has(state.mode)
    const overlay = describeSelection(selection, [shape.id]), size = imageSourceSize(shape), crop = imageCrop(shape)
    const asset = session.store.get(shape.props.assetId)
    return { ...overlay, kind: 'crop', ...(bare && { edges: false }), handles: bare ? [] : fittedHandles(overlay, fitCrop(overlay, state.camera.z, state.isCoarsePointer)), image: Object.freeze({ src: asset?.props.src || '', w: size.w, h: size.h, x: -crop.topLeft.x * size.w, y: -crop.topLeft.y * size.h, flipX: shape.props.flipX, flipY: shape.props.flipY, isAnimated: Boolean(asset?.props.isAnimated), playing: shape.props.playing }) }
  }
  const movesPicture = ({ kind, handle }) => !kind && !handle
  const rest = () => change({ mode: read().croppingId ? 'cropping' : 'idle' })
  function cancel() {
    if (turn.active) { turn.cancel(); return rest() }
    if (!gesture) return
    const { temporary } = gesture, cursor = movesPicture(gesture) && { handleCursor: null }
    gesture = null
    if (session.state.get().isGestureActive && !session.state.get().isSubmitting) session.cancelGesture()
    change({ ...cursor, ...(temporary && { croppingId: null }), mode: !temporary && read().croppingId ? 'cropping' : 'idle' })
  }
  function finish() { cancel(); change({ croppingId: null, mode: 'idle', handleCursor: null }) }
  function begin(id = read().selectedIds.length === 1 ? read().selectedIds[0] : null) {
    if (gesture && !read().croppingId) cancel()
    const shape = editableImage(session.store, id)
    if (session.state.get().isSubmitting || session.state.get().isGestureActive) throw editError('crop.finishFirst', [], { code: 'busy' })
    change({ croppingId: shape.id, selectedIds: [shape.id], cropAspectRatio: shape.props.crop?.isCircle ? 1 : null, mode: 'cropping', lastError: null })
  }
  function verify() {
    const now = selection.expected([gesture.shape.id])
    if (!session.state.get().isGestureActive || now.size !== gesture.expected.size || [...gesture.expected].some(([id, value]) => now.get(id) !== value)) {
      throw editError('changed.crop', [], { code: 'conflict' })
    }
  }
  function preview(command) {
    verify()
    session.preview([{ type: 'put', record: gesture.shape }, { type: 'crop_image', id: gesture.shape.id, ...command }])
    gesture.expected = selection.expected([gesture.shape.id])
    change({ mode: gesture.kind === 'zoom' ? 'crop-zooming' : gesture.handle ? 'crop-resizing' : 'crop-moving', ...(movesPicture(gesture) && { handleCursor: 'move' }) })
  }
  const handleAt = (input, overlay = describe(read())) => hitSelectionHandle(overlay, screenToCanvas(input.point, read().camera), read().camera.z, handleMetrics, isTouch(input))
  const frameOf = overlay => ({ ...overlay.bounds, rotation: overlay.rotation })
  // Outside the frame and on none of its handles, which is what was found under the press.
  function outside(input, handle) {
    const overlay = describe(read())
    if (!overlay || handle) return false
    const frame = frameOf(overlay), local = pointInFrame(frame, screenToCanvas(input.point, read().camera))
    return local.x < 0 || local.y < 0 || local.x > frame.w || local.y > frame.h
  }
  function down(input, temporary = false) {
    if (gesture || input.button !== 0) return
    const shape = current(), overlay = describe(read()), point = screenToCanvas(input.point, read().camera)
    const handle = handleAt(input, overlay), frame = frameOf(overlay)
    if (handle?.kind === 'rotate') return turn.begin(input, handle, frame)
    session.beginGesture()
    gesture = { shape, frame, handle, temporary, pointerId: input.pointerId, start: pointInFrame(frame, point), startCanvas: point, startScreen: input.point, expected: selection.expected([shape.id]) }
  }
  // Shift keeps the picture on the screen axis it has gone further on, ties horizontal.
  function onOneAxis(drag, point, shiftKey) {
    if (drag.handle || !shiftKey) return point
    const from = drag.startCanvas, dx = point.x - from.x, dy = point.y - from.y
    return Math.abs(dx) >= Math.abs(dy) ? { x: point.x, y: from.y } : { x: from.x, y: point.y }
  }
  function move(input) {
    const overlay = describe(read()), point = screenToCanvas(input.point, read().camera)
    if (!gesture) {
      change(selectionHandleCursor(handleAt(input, overlay), overlay?.rotation || 0)); return
    }
    if (input.pointerId !== gesture.pointerId) return
    gesture.lastInput = input
    if (Math.hypot(input.point.x - gesture.startScreen.x, input.point.y - gesture.startScreen.y) <= 4 && !gesture.changed) return
    const local = pointInFrame(gesture.frame, onOneAxis(gesture, point, input.shiftKey)), delta = { x: local.x - gesture.start.x, y: local.y - gesture.start.y }
    if (!gesture.handle) preview({ operation: 'move', delta })
    else {
      const shape = gesture.shape, ratio = read().cropAspectRatio || (input.shiftKey ? shape.props.w / shape.props.h : null)
      const crop = resizedImageCrop(shape, gesture.handle.id, delta, ratio)
      preview({ operation: 'set', crop })
    }
    gesture.changed = true
  }
  function up(input) {
    if (!gesture || input.pointerId !== gesture.pointerId) return
    move(input)
    // 2026-11-26, legacy tldraw 5.1.1, offscreen native down/up pairs:
    // a cropped width180 stays180 on the second edge down, resets240 on up.
    const { changed, handle, temporary } = gesture, ended = endGesture()
    return input.clickCount === 2 && handle && !changed && !temporary ? ended.then(() => action({ type: 'reset' })) : ended
  }
  function endGesture() {
    if (!gesture) return Promise.resolve()
    const { changed, temporary } = gesture, cursor = movesPicture(gesture) && { handleCursor: null }; gesture = null
    change({ ...cursor, mode: temporary ? 'idle' : 'cropping', ...(temporary && { croppingId: null }) })
    if (changed && session.state.get().isGestureActive) return session.commitGesture().catch(error => { report(error); throw error })
    if (session.state.get().isGestureActive) session.cancelGesture()
    return Promise.resolve()
  }
  function actionGesture(kind) {
    if (gesture || turn.active || !read().croppingId) throw editError('crop.enterFirst', [], { code: 'busy' })
    const shape = editableImage(session.store, read().croppingId)
    session.beginGesture()
    gesture = { kind, shape, expected: selection.expected([shape.id]) }
  }
  function action(action) {
    if (action?.type === 'start') return begin(action.id)
    // Ended from the toolbar's menu by Esc, the keys go back to the board.
    if (action?.type === 'finish') { finish(); if (action.toBoard) requestFocus?.('canvas'); return undefined }
    if (action?.type === 'cancel') return gesture || turn.active ? cancel() : finish()
    if (action?.type === 'zoom_begin') return actionGesture('zoom')
    if (action?.type === 'zoom') {
      if (gesture?.kind !== 'zoom') throw editFault('crop', 'Begin zooming the crop first.')
      preview({ operation: 'zoom', value: action.value }); gesture.changed = true; return
    }
    if (action?.type === 'zoom_end') return endGesture()
    if (action?.type === 'aspect' || action?.type === 'reset') {
      actionGesture('command')
      preview({ operation: action.type, preset: action.preset }); gesture.changed = true
      const ratio = action.type === 'aspect' && action.preset !== 'original' ? current().props.w / current().props.h : null
      return endGesture().then(() => change({ cropAspectRatio: ratio }))
    }
    throw editFault('crop', 'Unknown crop interaction.')
  }
  return { describe, cancel, finish, begin, action, zoom: id => { const shape = session.store.get(id); return shape?.type === 'image' ? imageCropZoom(shape) : 0 },
    dispatch(input) {
      if ((gesture || turn.active) && !read().croppingId) cancel()
      if (turn.active) {
        const result = turn.dispatch(input)
        if (!turn.active) rest()
        return { handled: true, result }
      }
      if (!read().croppingId && input.type === 'pointer_down' && holdsCommand(input, context) && input.button === 0 && read().toolId === 'select' && read().selectedIds.length === 1) {
        const id = read().selectedIds[0], point = screenToCanvas(input.point, read().camera)
        const handle = session.store.get(id)?.type === 'image' && hitSelectionHandle(describeSelection(selection, [id]), point, read().camera.z, handleMetrics)
        if (handle?.kind === 'resize') { begin(id); down(input, true); return { handled: true } }
      }
      const { selectedIds, selectionLocked } = read()
      const shortcutState = { ...read(), selectionType: selectedIds.length === 1 && !selectionLocked ? session.store.get(selectedIds[0])?.type : null }
      if (matchesCanvasShortcut('crop-enter', input, shortcutState) && read().toolId === 'select') {
        if (read().croppingId) { if (gesture) return { handled: true }; finish() }
        else if (read().selectedIds.length === 1 && session.store.get(read().selectedIds[0])?.type === 'image') begin()
        else return { handled: false }
        return { handled: true }
      }
      if (!read().croppingId) return { handled: false }
      if (input.type === 'key_down' && matchesCanvasShortcut('escape', input)) { if (gesture) cancel(); else finish(); return { handled: true } }
      // A modifier pressed or let go mid-drag counts at once, where the pointer is.
      if (gesture?.lastInput && ['key_down', 'key_up'].includes(input.type) && input.key === 'Shift') return { handled: true, result: move({ ...gesture.lastInput, shiftKey: input.shiftKey }) }
      if (input.type === 'pointer_down' && input.button === 0 && !gesture) {
        const command = holdsCommand(input, context), handle = handleAt(input)
        // With Command anything but a handle is pressed as if nothing were cropped,
        // and a handle crops once. Outside the frame the crop ends and the press goes on.
        if ((command && handle?.kind !== 'resize') || outside(input, handle)) { finish(); return { handled: false } }
        return { handled: true, result: down(input, command) }
      }
      if (input.type === 'pointer_down') return { handled: true, result: down(input) }
      if (input.type === 'pointer_move') return { handled: true, result: move(input) }
      if (input.type === 'pointer_up') return { handled: true, result: up(input) }
      if (input.type === 'pointer_cancel' && input.pointerId === gesture?.pointerId) return { handled: true, result: cancel() }
      return { handled: false }
    },
  }
}
