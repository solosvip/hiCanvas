import { matchesCanvasShortcut } from './shortcuts.js'
import { editFault } from '../words.js'

// A toolbar's buttons (#438): each chooses a tool, `{ toolId, geo? }` (the shape for the
// geometry tool), or, `{ media: true }`, opens the choice of pictures and videos. Pressed
// without a pointer (a click from the keyboard, or its number) a button does what a click
// does. 1–9 and 0 press the first ten buttons the interface shows (feature list A37), as the
// old toolbar's do, so what a number presses moves with the window's width and with the tool
// last taken from the overflow; the interface says which they are.
export function createToolbarButtons({ creation, openMedia }) {
  let numbered = Object.freeze([])
  const isMedia = button => Boolean(button) && typeof button === 'object' && Object.keys(button).length === 1 && button.media === true
  function checked(button) {
    if (isMedia(button)) return Object.freeze({ media: true })
    creation.checkButton(button)
    return Object.freeze({ ...button })
  }
  const press = button => isMedia(button) ? openMedia() : creation.pickTool(button)
  function number(list) {
    if (!Array.isArray(list) || list.length > 10) throw editFault('Numbered toolbar buttons need a list of at most ten.', 'interaction')
    numbered = Object.freeze(list.map(checked))
  }
  function handle(input) {
    if (!matchesCanvasShortcut('toolbar-slot', input)) return { handled: false }
    const button = numbered[(Number(input.key) + 9) % 10]
    if (!button) return { handled: false }
    return { handled: true, result: press(button) }
  }
  return { press, number, handle }
}
