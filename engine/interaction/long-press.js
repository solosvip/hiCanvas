// A press held still for half a second counts as the start of a drag (isolated legacy,
// 2026-12-01, N23-N29): the host's frames bring the time, and then a move to where the
// pointer is, marked longPress, goes where a move would. What would be moved, resized,
// rotated or dragged is, with nothing moved yet; elsewhere it changes nothing. Only a
// press with the select tool waits. Moves within the drag distance on the way do not
// start the wait again; a pointer moved further, let go or cancelled ends it, and so
// does whatever cancels the tool (another tool, the window losing focus).
// Frame gaps longer than MAX_FRAME_GAP_MS mean the page was frozen; that gap is
// excluded from the hold time so a laggy frame doesn't falsely trigger a drag.
export const LONG_PRESS_MS = 500
const DRAG_DISTANCE = 4
const MAX_FRAME_GAP_MS = 100

export function createLongPress() {
  let press = null
  let lastFrameTime = null
  return {
    observe(input, selecting) {
      if (input.type === 'pointer_down') {
        press = selecting && input.target === 'canvas' && input.button === 0
          ? { time: input.time, point: input.point, heldMs: 0 }
          : null
        lastFrameTime = input.type === 'pointer_down' ? input.time : null
      } else if (!press) return
      else if (input.type === 'pointer_up' || input.type === 'pointer_cancel') { press = null; lastFrameTime = null }
      else if (input.type === 'pointer_move' && Math.hypot(input.point.x - press.point.x, input.point.y - press.point.y) > DRAG_DISTANCE) { press = null; lastFrameTime = null }
    },
    cancel() { press = null; lastFrameTime = null },
    get waiting() { return press !== null },
    // True once, when the press has been held long enough (excluding frozen-frame gaps).
    due(time) {
      if (!press) return false
      if (lastFrameTime !== null) {
        const gap = time - lastFrameTime
        // Count normal frame gaps; skip frozen gaps (> MAX_FRAME_GAP_MS)
        if (gap <= MAX_FRAME_GAP_MS) press.heldMs += gap
      }
      lastFrameTime = time
      if (press.heldMs < LONG_PRESS_MS) return false
      press = null
      lastFrameTime = null
      return true
    },
  }
}