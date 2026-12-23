// A press held still for half a second counts as the start of a drag (isolated legacy,
// 2026-12-01, N23-N29): the host's frames bring the time, and then a move to where the
// pointer is, marked longPress, goes where a move would. What would be moved, resized,
// rotated or dragged is, with nothing moved yet; elsewhere it changes nothing. Only a
// press with the select tool waits. Moves within the drag distance on the way do not
// start the wait again; a pointer moved further, let go or cancelled ends it, and so
// does whatever cancels the tool (another tool, the window losing focus).
export const LONG_PRESS_MS = 500
// The most a frame adds to the time held. A page that was stuck for longer hears only afterwards that the button was let go
// meanwhile: the time it was stuck is not time held, or a click would be taken for a drag (#909).
const FRAME_MS = 100
const DRAG_DISTANCE = 4

export function createLongPress() {
  let press = null
  return {
    observe(input, selecting) {
      if (input.type === 'pointer_down') {
        const waits = selecting && input.target === 'canvas' && input.button === 0
        press = waits ? { held: 0, last: input.time, point: input.point } : null
      } else if (!press) return
      else if (input.type === 'pointer_up' || input.type === 'pointer_cancel') press = null
      else if (input.type === 'pointer_move' && Math.hypot(input.point.x - press.point.x, input.point.y - press.point.y) > DRAG_DISTANCE) press = null
    },
    cancel() { press = null },
    get waiting() { return press !== null },
    // True once, when the press has been held long enough.
    due(time) {
      if (!press) return false
      press.held += Math.min(time - press.last, FRAME_MS)
      press.last = time
      if (press.held < LONG_PRESS_MS) return false
      press = null
      return true
    },
  }
}
