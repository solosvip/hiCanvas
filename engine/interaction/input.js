import { editFault } from '../words.js'
// Every input carries time: monotonic host-clock milliseconds; no clock is read here.
// A host that raises an input's time (to keep it monotonic when a frame ran before the event was
// delivered, or to the moment the editor is given a press, #760) gives a pointer_* its own, unraised
// one as eventTime. Whatever judges how quick a person was, two clicks or a flick, reads that
// (happenedAt, #747); animation and waiting read time.
// CSS screen coordinates relative to the canvas host; never raw host events.
// pointer_*: point, pointerId, pointerType, pressure, button, buttons, modifiers.
// key_*: key, code, repeat, modifiers. wheel: point, delta in CSS pixels, modifiers.
// pointer_leave: the pointer is no longer over the board (it left, or is over some
// interface on it); nothing is hovered until it moves over the board again, and a mouse's
// clicks before and after it are not one double click (#662). Never sent for a captured
// pointer. It carries no position.
// clickCount is editor-derived after normalization (click-count.js); hosts do not supply it.
// longPress marks a pointer_move the editor makes itself when a press is held still (long-press.js).
// double_click is only for the minimap widget: the host forwards the native dblclick there
// so the OS double-click speed applies. Canvas tools must use clickCount instead.
// context_menu: the window asked for the board's menu (a right press, Control and a press on
// a Mac, a long touch), after the press itself; it carries point and modifiers (#440).
const types = new Set([
  'pointer_down', 'pointer_move', 'pointer_up', 'pointer_cancel', 'pointer_leave', 'key_down', 'key_up', 'wheel', 'frame', 'double_click', 'context_menu',
])
// When the event behind a pointer input happened.
export const happenedAt = input => input.eventTime ?? input.time
// The last pointer input once more, for a frame or a key: at that time, not when it was itself.
export const again = (input, time, changed) => ({ ...input, ...changed, time, eventTime: undefined })
export function normalizeInput(input) {
  if (!input || !types.has(input.type)) throw editFault('input', 'Unknown canvas input.')
  if (!Number.isFinite(input.time) || input.time < 0) throw editFault('input', 'Input time must be a finite, non-negative number of milliseconds.')
  const result = { type: input.type, time: input.time }
  if (input.type === 'frame' || input.type === 'pointer_leave') return result
  if (input.target !== undefined && !['canvas', 'minimap'].includes(input.target)) throw editFault('input', 'Unknown canvas input target.')
  result.target = input.target || 'canvas'
  if (input.canvasPoint) {
    if (![input.canvasPoint.x, input.canvasPoint.y].every(Number.isFinite)) throw editFault('input', 'A canvas anchor needs finite screen coordinates.')
    result.canvasPoint = { x: input.canvasPoint.x, y: input.canvasPoint.y }
  }
  for (const key of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey']) result[key] = Boolean(input[key])
  if (input.type.startsWith('key_')) return { ...result, key: String(input.key || ''), code: String(input.code || ''), repeat: Boolean(input.repeat), isComposing: Boolean(input.isComposing), keyCode: input.keyCode === 229 ? 229 : 0 }
  if (input.type !== 'pointer_cancel' || input.point) {
    if (![input.point?.x, input.point?.y].every(Number.isFinite)) throw editFault('input', 'A pointer needs finite screen coordinates.')
    result.point = { x: input.point.x, y: input.point.y }
  }
  if (input.type === 'context_menu') return result
  if (input.type === 'wheel') {
    if (![input.delta?.x, input.delta?.y].every(Number.isFinite)) throw editFault('input', 'A wheel needs a finite movement in pixels.')
    return { ...result, delta: { x: input.delta.x, y: input.delta.y } }
  }
  return {
    ...result, pointerId: input.pointerId ?? 1, pointerType: input.pointerType || 'mouse', pressure: Math.min(1, Math.max(0, Number(input.pressure) || 0)),
    button: input.button ?? 0, buttons: input.buttons ?? 0, ...(Number.isFinite(input.eventTime) && { eventTime: input.eventTime }),
    ...(input.afterText === true && { afterText: true }),
  }
}
