import { cameraActionFor, matchesCanvasShortcut, findCanvasShortcut } from './shortcuts.js'
import { anchoredZoom, centerOf, checkedViewport, fitBetween, fitCamera, liesBetween, stepZoom } from './camera-math.js'
import { createCameraMotion } from './camera-motion.js'
import { createCameraPan } from './camera-pan.js'
import { createZoomTool } from './camera-zoom-tool.js'
import { editFault } from '../words.js'

// The input device, 反转缩放 and 减少动画 are read from the state as they are now (preferences.js).
export function createCameraNavigation({ session, read, change, content, cancelTool, setTool }) {
  const motion = createCameraMotion({ read, change })
  let space = false, point = null, edgePointer = null, lastFrame = null
  const viewport = () => read().viewport
  // Each move of the view (#442): where it takes the camera, zooming about `at`, and whether it
  // would do something now, read from the interaction's state so that what shows it follows.
  const fitted = ids => fitCamera(content.bounds(ids), viewport())
  const moves = new Map(Object.entries({
    'zoom-in': { to: ({ camera }, at) => anchoredZoom(camera, stepZoom(camera.z, 1), at), can: () => true },
    'zoom-out': { to: ({ camera }, at) => anchoredZoom(camera, stepZoom(camera.z, -1), at), can: () => true },
    'reset-zoom': { to: ({ camera }, at) => anchoredZoom(camera, 1, at), can: ({ camera }) => camera.z !== 1 },
    'fit-all': { to: () => fitted(), can: ({ hasContent }) => hasContent },
    'fit-selection': { to: ({ selectedIds }) => fitted(selectedIds), can: ({ selectedIds }) => selectedIds.length > 0 },
    'return-content': {
      to: ({ camera, selectedIds }) => fitCamera(content.bounds(selectedIds.length ? selectedIds : undefined), viewport(), Math.min(1, camera.z)),
      can: ({ contentOffscreen }) => contentOffscreen,
    },
  }))
  function move(action) {
    const value = moves.get(action)
    if (!value) throw editFault('view', 'Unknown view action.')
    return value
  }
  function navigate(action, anchor = null, time = 0) {
    const state = read(), at = anchor?.atPointer ? point || centerOf(viewport()) : anchor || centerOf(viewport())
    motion.animate(move(action).to(state, at), time)
  }
  // What an interface keeps free round an AI frame just made (#949): one that does not lie between the edges of `seen`
  // has the view drawn back until it lies between those of `fit`. Without it the view stays, as the old one's.
  let room = null
  function roomForMade(value) {
    room = value
    return () => { if (room === value) room = null }
  }
  function showMade(id) {
    const bounds = room && content.bounds([id]), { camera } = read()
    if (bounds && !liesBetween(bounds, camera, viewport(), room.seen)) motion.animate(fitBetween(bounds, viewport(), room.fit, camera.z), null)
  }
  // Fit a box between the given edges of the view at no more than `maxZoom` (#979).
  function showBox(bounds, edges, maxZoom = 1.2) {
    if (bounds) motion.animate(fitBetween(bounds, viewport(), edges, maxZoom), null)
  }
  const can = action => move(action).can(read())
  const pan = createCameraPan({ read, change, motion, cancelTool, navigate })
  const zoom = createZoomTool({ read, change, motion, navigate, viewport, content })
  function releaseKeys() {
    if (space || zoom.active()) { pan.cancel(); zoom.leave(); motion.stop() }
    space = false; change({ temporaryTool: null })
  }
  function cancel() { space = false; edgePointer = null; pan.cancel(); zoom.leave(lastFrame || 0, true); motion.stop(); change({ needsFrame: false, temporaryTool: null }) }
  function edgeActive() { return read().edgeScrolling && edgePointer && ['dragging', 'marquee'].includes(read().mode) }
  function edgeTick(input) {
    if (!edgeActive()) return false
    const { w, h } = viewport(), p = edgePointer.point, margin = 32
    const speed = (v, size) => v < margin ? Math.max(-1, (v - margin) / margin) : v > size - margin ? Math.min(1, (v - size + margin) / margin) : 0
    const x = speed(p.x, w), y = speed(p.y, h)
    if (!x && !y) return false
    const dt = Math.min(32, Math.max(0, input.time - (lastFrame ?? input.time - 16))), camera = read().camera
    change({ camera: { ...camera, x: camera.x - x * dt / camera.z, y: camera.y - y * dt / camera.z } })
    // Re-feed the held pointer after moving the camera: previews stay attached
    // to its canvas position and still belong to the same runtime gesture.
    return { ...edgePointer, time: input.time }
  }
  function handle(input) {
    if (input.point) point = input.point
    if (input.type === 'frame') {
      motion.tick(input.time)
      const replay = edgeTick(input); lastFrame = input.time
      return { handled: true, replay }
    }
    if (input.type === 'wheel') {
      motion.stop()
      // Legacy #85: fresh automatic sessions pan for native integer scrolls
      // of 1/10/40/100/120px, as well as after a pinch. Magnitude alone is
      // not evidence of a mouse; explicit mouse mode selects wheel zoom.
      const { inputDevice, invertZoom } = read(), device = inputDevice || 'trackpad', pinch = input.ctrlKey || input.metaKey
      if (device === 'mouse' || pinch) {
        const delta = Math.max(-10, Math.min(10, input.delta.y)) * .01 * (device === 'mouse' && invertZoom && !pinch ? -1 : 1)
        change({ camera: anchoredZoom(read().camera, read().camera.z * (1 - delta), input.point) })
      } else {
        const camera = read().camera
        const x = input.shiftKey && !input.delta.x ? input.delta.y : input.delta.x, y = input.shiftKey && !input.delta.x ? 0 : input.delta.y
        change({ camera: { ...camera, x: camera.x - x / camera.z, y: camera.y - y / camera.z } })
      }
      return { handled: true }
    }
    if (session.state.get().isGestureActive && input.type.startsWith('key_') && input.key.toLowerCase() === 'z') return { handled: false }
    if (input.type === 'pointer_down') motion.stop()
    if (zoom.handle(input)) return { handled: true }
    if (input.type.startsWith('key_')) {
      const down = input.type === 'key_down', key = input.key.toLowerCase()
      if (matchesCanvasShortcut('escape-folded', input)) { if (down) cancel(); return { handled: false } }
      if (matchesCanvasShortcut('space', input)) { if (!session.state.get().isGestureActive) space = down; change({ temporaryTool: space ? 'hand' : null }); return { handled: true } }
      if (space && matchesCanvasShortcut('pan-direction', input, read())) {
        if (down) {
          // Native #122: Right/Left move ±1280 CSS px, Down/Up ±900 at
          // 1280×900; z=2 halves page travel, z=.5 doubles it. The 320ms
          // transition follows cubic ease-in/out; keyup does not stop it.
          const camera = read().camera, { w, h } = viewport()
          const dx = key === 'arrowleft' ? w : key === 'arrowright' ? -w : 0
          const dy = key === 'arrowup' ? h : key === 'arrowdown' ? -h : 0
          motion.animate({ ...camera, x: camera.x + dx / camera.z, y: camera.y + dy / camera.z }, input.time, { duration: 320, easeInOut: true })
        }
        return { handled: true }
      }
      if (!down || input.repeat) return { handled: false }
      const toolBinding = findCanvasShortcut('camera-tool', input)
      if (toolBinding) return { handled: setTool(toolBinding.tool) }
      if (matchesCanvasShortcut('camera-zoom', input)) {
        navigate(cameraActionFor('camera-zoom', key), input.shiftKey ? point : null, input.time)
        return { handled: true }
      }
      if (matchesCanvasShortcut('camera-view', input)) { navigate(cameraActionFor('camera-view', key), null, input.time); return { handled: true } }
      return { handled: false }
    }
    if (pan.touch(input)) return { handled: true }
    if (pan.isDragging() || input.type === 'pointer_down' && (input.button === 1 || space) && !session.state.get().isGestureActive) return { handled: pan.pan(input) }
    if (input.type === 'pointer_move') edgePointer = input
    if (['pointer_up', 'pointer_cancel'].includes(input.type)) edgePointer = null
    return { handled: false }
  }
  return { handle, navigate, can, cancel, roomForMade, showMade, showBox, releaseKeys, pan: pan.pan, cancelPan: pan.cancel,
    centerOn(point, time) { const camera = read().camera, v = viewport(); motion.animate({ ...camera, x: v.w / (2 * camera.z) - point.x, y: v.h / (2 * camera.z) - point.y }, time) },
    reset: () => { cancel(); lastFrame = null },
    finishFrame() {
      const edge = edgeActive() && (() => { const p = edgePointer.point, v = viewport(); return p.x < 32 || p.y < 32 || p.x > v.w - 32 || p.y > v.h - 32 })()
      change({ needsFrame: Boolean(motion.active() || edge) })
    },
    setViewport: value => change({ viewport: checkedViewport(value) }),
  }
}
