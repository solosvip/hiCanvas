import { createScribble } from './scribble.js'
import { holdsCommand } from './modifiers.js'

const boxBetween = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })

// Selecting by dragging: what the box from the press to the pointer touches (or
// encloses), with Alt what the line of the pointer crosses. The keys are asked on
// every move and may be pressed and let go on the way (isolated legacy, 2026-12-01,
// J24-J26): Shift keeps base, what was selected, with what is found; Ctrl or Command
// turns touching into enclosing and back; Alt starts a new line where the pointer is
// (on purpose: in legacy where it was a move earlier), or at the press if it never
// moved, and letting it go is back to the box.
export function createBrush(context, { start, scope, base }) {
  const { targets, read } = context
  let stroke = null, last = start
  return {
    move(input, point) {
      const enclosing = read().isWrapMode !== (input.ctrlKey || holdsCommand(input, context))
      stroke = input.altKey ? stroke || createScribble(targets, scope, last, input.time) : null
      last = point
      const drawn = stroke?.move(point, input.time), box = stroke ? null : boxBetween(start, point)
      const ids = stroke ? drawn.ids : targets.query(box, scope, enclosing)
      return { mode: stroke ? 'scribble' : 'marquee', marquee: box, scribble: drawn?.overlay || null, selectedIds: [...new Set([...(input.shiftKey ? base : []), ...ids])] }
    },
    get needsFrame() { return Boolean(stroke?.needsFrame) },
    frame: time => stroke && stroke.age(time),
  }
}
