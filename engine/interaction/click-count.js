import { happenedAt } from './input.js'
import { matchesCanvasShortcut } from './shortcuts.js'

// Shared editor input policy. The 400ms / 16 screen-CSS-pixel limits come
// from the previously observed hand-tool behaviour in camera-pan.js.
// camera-pan retains its own counting until its separate migration.
export function createClickCounter() {
  let previous = null
  const pressed = new Map()
  return function countClicks(input) {
    const result = { ...input }
    // A mouse that left the board in between, to press a panel's button say, did not click twice in a row on it: that
    // press never reaches the board. Chromium's button also takes the focus, WebKit's on a Mac does not (#662). A finger
    // or a pen leaves whenever it lifts, so theirs go on.
    if (input.type === 'pointer_leave') {
      if (previous?.pointerType === 'mouse') previous = null
      return result
    }
    // Physical-pointer Escape cancels through the tool; it ends the run too, before a later ordinary click can become click #2.
    if (input.type === 'key_down' && matchesCanvasShortcut('escape', input)) {
      previous = null
      pressed.clear()
      return result
    }
    if (input.type === 'pointer_cancel') {
      pressed.delete(input.pointerId)
      previous = null
      return result
    }
    if (input.type === 'pointer_move') {
      const press = pressed.get(input.pointerId)
      if (press && Math.hypot(input.point.x - press.point.x, input.point.y - press.point.y) >= 16) previous = null
      return result
    }
    if (input.type === 'pointer_down') {
      const consecutive = previous && happenedAt(input) - happenedAt(previous) <= 400
        && Math.hypot(input.point.x - previous.point.x, input.point.y - previous.point.y) < 16
        && input.button === previous.button && input.pointerType === previous.pointerType
      const clickCount = consecutive ? previous.clickCount + 1 : 1
      previous = { ...input, point: { ...input.point }, clickCount }
      pressed.set(input.pointerId, { point: { ...input.point }, clickCount })
      result.clickCount = clickCount
    }
    if (input.type === 'pointer_up') {
      result.clickCount = pressed.get(input.pointerId)?.clickCount || 1
      pressed.delete(input.pointerId)
    }
    return result
  }
}
