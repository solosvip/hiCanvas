import { screenToCanvas } from '../../renderer/geometry.js'

// What the menu of a double press on nothing puts at the point (#949): words being typed, a note, a frame (a plain
// one or a picture's for AI), or pictures of the host's choosing. A tool is taken up, pressed and let go there as by
// hand, and left again.
export function createAt(context, { kind, point, canUse, switchTool, openMedia }) {
  if (context.session.state.get().isBlocked) return false
  if (kind === 'picture') return openMedia(point)
  if (!canUse(kind)) return false
  if (kind === 'text') return context.textEditing.create(screenToCanvas(point, context.read().camera))
  const tool = switchTool(kind)
  if (tool.activateAt) return tool.activateAt(point)
  const pointer = (type, buttons) => ({ type, point, button: 0, buttons, pointerId: 'create-at', pointerType: 'mouse' })
  tool.dispatch(pointer('pointer_down', 1))
  return tool.dispatch(pointer('pointer_up', 0))
}
