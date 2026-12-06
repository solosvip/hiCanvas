import { cursorName } from './cursor-name.mjs'

// A step of the window check (host-electron.mjs) for the board's cursor in the product app (#519),
// read where the window shows it: on the element under the pointer. The same places in either
// editor, nothing moved and nothing panned: the board, inside a rectangle once chosen, its top left
// corner and top edge, just out past that corner, then the hand and the pen over the board. The
// pen and the hand are put down again, and the rectangle let go. `tools` are host-electron's;
// `shape` is the editor's selector for the rectangle, `ground` for its bare board.
export async function boardCursors({ page, run, wait }, { shape, ground }) {
  const mouse = (type, [x, y]) => page.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
  const key = keyCode => { for (const type of ['keyDown', 'char', 'keyUp']) page.sendInputEvent({ type, keyCode }) }
  const [x, y, w, h] = await run(`(r => [r.left, r.top, r.width, r.height].map(Math.round))(
    document.querySelector(${JSON.stringify(shape)}).getBoundingClientRect())`)
  // Bare board beside the rectangle, on whichever side has some.
  const sides = [[x + w + 50, y + h / 2], [x - 50, y + h / 2], [x + w / 2, y - 50], [x + w / 2, y + h + 50]].map(point => point.map(Math.round))
  const free = await run(`${JSON.stringify(sides)}.find(([px, py]) => document.elementFromPoint(px, py)?.matches(${JSON.stringify(ground)}))`)
  if (!free) throw new Error('光标检查在矩形旁边找不到空白画板')
  const seen = async point => {
    mouse('mouseMove', point)
    await wait(250)
    return run(`getComputedStyle(document.elementFromPoint(${point})).cursor`)
  }
  const middle = [x + Math.round(w / 2), y + Math.round(h / 2)]
  const read = { board: await seen(free) }
  mouse('mouseDown', middle)
  await wait(60)
  mouse('mouseUp', middle)
  await wait(300)
  Object.assign(read, { inside: await seen(middle), corner: await seen([x, y]), edge: await seen([middle[0], y]), beyond: await seen([x - 8, y - 8]) })
  key('h')
  await wait(300)
  read.hand = await seen(free)
  key('d')
  await wait(300)
  read.pen = await seen(free)
  key('v')
  key('Escape')
  await wait(300)
  return read
}

// The new editor's cursor by the name of its picture ("resize 45"), and the kind of each as the old
// one tells it: by the system cursor its picture falls back to, the same for its resize and turn.
export const cursorNames = read => Object.fromEntries(Object.entries(read).map(([place, value]) => [place, cursorName(value)]))
const fallbacks = { default: 'default', resize: 'pointer', rotate: 'pointer', move: 'move', grab: 'grab', grabbing: 'grabbing', cross: 'crosshair' }
export const cursorKinds = names => Object.fromEntries(Object.entries(names).map(([place, name]) => [place, fallbacks[name.split(' ')[0]]]))
export const oldCursorKinds = read => Object.fromEntries(Object.entries(read).map(([place, value]) => [place, /,\s*([a-z-]+)\s*$/.exec(value)?.[1] ?? value]))
