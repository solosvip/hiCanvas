import { useRef } from 'react'

// A slider's moves in one order however it is moved (#443): moved by the pointer, Radix's slider says
// each change and then, let go, that it is settled (or nothing, let go where it started); moved by a
// key, it says the new value is settled before it says it changed. Here: `move(value)` for each change
// while it slides, then once `settle(value)`, or `drop()` let go where it started; a key's change is
// its settling alone. `onPointerUp` goes on the slider too.
export function sliderSteps(handlers, later = queueMicrotask) {
  let sliding = false, settledFirst = false
  return {
    onValueChange: value => {
      if (settledFirst) { settledFirst = false; return }
      sliding = true
      handlers().move(value)
    },
    onValueCommit: value => {
      settledFirst = !sliding
      sliding = false
      handlers().settle(value)
    },
    // After the slider has had the let-go (it settles there, if it moved anywhere).
    onPointerUp: () => later(() => {
      if (!sliding) return
      sliding = false
      handlers().drop()
    }),
  }
}

// The same, for a slider drawn by React: its handlers are this render's.
export function useSliderSteps(move, settle, drop) {
  const latest = useRef(null), steps = useRef(null)
  latest.current = { move, settle, drop }
  steps.current ??= sliderSteps(() => latest.current)
  return steps.current
}
