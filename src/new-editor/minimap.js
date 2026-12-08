import { mountCanvasMinimap } from '../../renderer/index.js'
import { modifiers, wheelDelta } from './input.js'

// The minimap drawn into a place an interface leaves for it (#442): the drawing is the
// renderer's, framing, hit testing, dragging and the camera the editor's; this is the host's
// part between them. It mounts the drawing, gives the editor its size, turns its pointer,
// double click, wheel and arrow keys into the editor's input (`dispatch`, the host's, which
// keeps its clock and frames), and draws what the editor says (`update`). Taken out of the
// preview page's shell (#98), which uses it too.
export function attachMinimap(slot, interaction, { store, pageId, host, dispatch }) {
  const doc = slot.ownerDocument, win = doc.defaultView
  let { theme, language } = interaction.state.get()
  const view = mountCanvasMinimap(slot, { store, pageId, theme, language }), element = view.element
  const captured = new Set(), stops = []
  // The minimap lies outside the canvas host; its keys still belong to the canvas input
  // context (#122), except the arrows, which it dispatches itself as minimap panning (#124).
  element.dataset.canvasInputOwner = 'canvas'; element.dataset.canvasOwnArrows = ''
  // Found by the old app's test id; out of the Tab order, as the old one is (what it does is all
  // on keys elsewhere: the zoom menu's, the view's), taking the arrows once clicked.
  element.dataset.testid = 'minimap.canvas'; element.tabIndex = -1
  function send(event, type) {
    const rect = element.getBoundingClientRect(), canvas = host.getBoundingClientRect()
    dispatch({
      type, time: event.timeStamp, target: 'minimap', point: { x: event.clientX - rect.left, y: event.clientY - rect.top },
      canvasPoint: { x: event.clientX - canvas.left, y: event.clientY - canvas.top }, pointerId: event.pointerId, pointerType: event.pointerType,
      pressure: event.pressure, button: event.button, buttons: event.buttons, ...modifiers(event),
      ...(type === 'wheel' && { delta: wheelDelta(event, host) }),
    })
  }
  function release() {
    for (const id of captured) if (element.hasPointerCapture(id)) element.releasePointerCapture(id)
    captured.clear()
  }
  function listen(target, type, listener, options) {
    target.addEventListener(type, listener, options)
    stops.push(() => target.removeEventListener(type, listener, options))
  }
  const pointerTypes = { pointerdown: 'pointer_down', pointermove: 'pointer_move', pointerup: 'pointer_up', pointercancel: 'pointer_cancel' }
  for (const [name, type] of Object.entries(pointerTypes)) {
    listen(element, name, event => {
      if (type === 'pointer_down') {
        if (event.button !== 0 || captured.size && !captured.has(event.pointerId)) return
        element.focus({ preventScroll: true }); element.setPointerCapture(event.pointerId); captured.add(event.pointerId)
      }
      event.preventDefault(); event.stopPropagation(); send(event, type)
      if (['pointer_up', 'pointer_cancel'].includes(type) && captured.delete(event.pointerId) && element.hasPointerCapture(event.pointerId)) {
        element.releasePointerCapture(event.pointerId)
      }
    })
  }
  listen(element, 'lostpointercapture', event => {
    if (captured.delete(event.pointerId)) dispatch({ type: 'pointer_cancel', target: 'minimap', time: event.timeStamp, pointerId: event.pointerId })
  })
  listen(element, 'dblclick', event => { event.preventDefault(); event.stopPropagation(); send(event, 'double_click') })
  listen(element, 'wheel', event => { event.preventDefault(); event.stopPropagation(); send(event, 'wheel') }, { passive: false })
  for (const [name, type] of [['keydown', 'key_down'], ['keyup', 'key_up']]) {
    listen(element, name, event => {
      if (!event.key.startsWith('Arrow')) return
      event.preventDefault(); event.stopPropagation()
      dispatch({ type, target: 'minimap', time: event.timeStamp, key: event.key, code: event.code, repeat: event.repeat, ...modifiers(event) })
    })
  }
  listen(win, 'blur', () => {
    const ids = [...captured]
    release()
    for (const pointerId of ids) dispatch({ type: 'pointer_cancel', time: 0, target: 'minimap', pointerId })
  })
  const rect = element.getBoundingClientRect()
  interaction.setMinimap({ w: rect.width, h: rect.height })
  return {
    element,
    update(state) {
      if (state.theme !== theme) { theme = state.theme; view.setTheme(theme) }
      if (state.language !== language) { language = state.language; view.setLanguage(language) }
      if (!state.minimap) return
      view.setView(state.minimap.layout, state.selectedIds)
      element.dataset.dragging = String(state.minimap.dragging)
    },
    // Closed, or the window too narrow for it: the keys go back to the board.
    unmount() {
      if (doc.activeElement === element) host.focus({ preventScroll: true })
      release()
      for (const stop of stops.splice(0)) stop()
      try { interaction.setMinimap(null) } catch { /* 编辑器已先关闭。 */ }
      view.unmount()
    },
  }
}
