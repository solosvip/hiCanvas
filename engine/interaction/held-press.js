// Where a kept press goes when it is given at last (held-input.js). It is kept as a place on the
// board. With the select tool, the one tool that takes hold of things, it means what was under it
// when it was made: it keeps its place on that object as the object moved or changed size
// meanwhile, and goes, with everything after it, if the object is no longer there to be pressed.
// With any other tool it means the place: a stroke drawn again lands where it was drawn.
import { canvasToScreen, screenToCanvas } from '../../renderer/geometry.js'

// How far outside an object a press still takes hold of it, on the screen: its handles.
const HANDLE = 12
const NOTHING = Object.freeze({ x: 0, y: 0 })

// Where the point at `value` of an object spanning `size` from `was` is once it spans `next` from
// `now`: by an edge, where its handles are, as far from that edge; inside, at the same part of it.
function along(value, was, size, now, next, reach) {
  const from = value - was, edge = Math.min(reach, size / 4)
  if (next === size || from <= edge) return now + from
  if (from >= size - edge) return now + next - (size - from)
  return now + from * next / size
}

export function createHeldPresses({ read, pick, boundsOf }) {
  const toBoard = point => screenToCanvas(point, read().camera)
  const under = point => pick.at(toBoard(point), read())?.object ?? null
  // What a press is on: the object there, else the chosen one whose handles it is by.
  function aim(point) {
    const id = under(point)
    if (id) return { id, sure: true, at: boundsOf(id) }
    const { x, y } = toBoard(point), reach = HANDLE / read().camera.z
    const near = read().selectedIds.find(chosen => {
      const box = boundsOf(chosen)
      return box && x >= box.x - reach && y >= box.y - reach && x <= box.x + box.w + reach && y <= box.y + box.h + reach
    })
    return near ? { id: near, sure: false, at: boundsOf(near) } : { id: null, sure: true }
  }
  // What is kept with an input that has a point; `on` is the press it belongs to.
  const place = (input, on) => ({ input, board: toBoard(input.point), camera: read().camera, on })
  // The kept input as it is to be given now; null when what it was made on is gone. The tool is
  // the one the press meets now, after whatever was kept before it. The hand pulls the screen:
  // its press stays where it was there.
  function moved({ input, board, camera, on }) {
    if (!board) return input
    if (on && input.type === 'pointer_down') {
      on.pans = read().toolId === 'hand'
      on.takes = read().toolId === 'select'
      const now = on.takes && on.id ? boundsOf(on.id) : null
      if (on.takes && on.id && !now) return null
      const reach = HANDLE / read().camera.z, { at } = on
      on.by = !now ? NOTHING : {
        x: along(board.x, at.x, at.w, now.x, now.w, reach) - board.x,
        y: along(board.y, at.y, at.h, now.y, now.h, reach) - board.y,
      }
    }
    if (on?.pans) return input
    const by = on?.by || NOTHING
    // Untouched where nothing moved: a round trip through the camera may be off by a hair.
    const still = camera === read().camera && !by.x && !by.y
    const point = still ? input.point : canvasToScreen({ x: board.x + by.x, y: board.y + by.y }, read().camera)
    if (on?.takes && on.sure && input.type === 'pointer_down' && under(point) !== on.id) return null
    return { ...input, point }
  }
  return { aim, place, moved }
}
