import { matchesCanvasShortcut } from './shortcuts.js'

// The toolbar's numbered buttons (#438, feature list A37): 1–9 and 0 press the first ten buttons
// the interface shows, as the old toolbar's do, so what a number picks moves with the window's
// width and with the tool last taken from the overflow. The interface says which they are: a
// tool, with its shape for the geometry tool, or `{ media: true }` for choosing pictures and videos.
export function createToolbarSlots({ creation, canUseTool, openMedia }) {
  let slots = Object.freeze([])
  function set(list) {
    if (!Array.isArray(list) || list.length > 10) throw new Error('工具栏编号按钮需要最多十个的列表。')
    slots = Object.freeze(list.map(slot => {
      if (slot && typeof slot === 'object' && Object.keys(slot).length === 1 && slot.media === true) return Object.freeze({ media: true })
      creation.checkButton(slot, canUseTool, '工具未向本产品开放。')
      return Object.freeze({ ...slot })
    }))
  }
  function handle(input) {
    if (!matchesCanvasShortcut('toolbar-slot', input)) return { handled: false }
    const slot = slots[(Number(input.key) + 9) % 10]
    if (!slot) return { handled: false }
    return { handled: true, result: slot.media ? openMedia() : creation.pickTool(slot) }
  }
  return { set, handle }
}
