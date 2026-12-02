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
// From inside a group what is outside is found as well (N13): each move counts from
// where the selection was, and the selection is then in the innermost group that has
// all of it, or stays where it was when nothing is found. So the next move, also the
// one that comes with letting go, finds a member as its group once that is left; a
// line keeps what it crossed before.
export function createBrush(context, { start, base }) {
  const { targets, read } = context
  let stroke = null, last = start, keeping = false
  const scope = () => read().focusedGroupId
  function found(ids) {
    const selectedIds = targets.roots([...new Set([...(keeping ? base : []), ...ids])])
    return { selectedIds, focusedGroupId: selectedIds.length ? targets.commonScope(selectedIds) : scope() }
  }
  return {
    move(input, point) {
      const enclosing = read().isWrapMode !== (input.ctrlKey || holdsCommand(input, context)); keeping = input.shiftKey
      stroke = input.altKey ? stroke || createScribble(targets, scope, last, input.time) : null
      last = point
      const drawn = stroke?.move(point, input.time)
      const box = stroke ? null : boxBetween(start, point)
      return { mode: stroke ? 'scribble' : 'marquee', marquee: box, scribble: drawn?.overlay || null, ...found(stroke ? drawn.ids : targets.query(box, scope(), enclosing)) }
    },
    get needsFrame() { return Boolean(stroke?.needsFrame) },
    frame: time => stroke && stroke.age(time),
  }
}
