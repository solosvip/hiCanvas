import { canvasToScreen } from '../../renderer/geometry.js'

// The view of a board: carried to another place, fitted round things.
export function createView({ view, slot, interaction, boxOf, union }) {
  // The view carried to another place, with the ease of the interface; let go by any press, wheel or key.
  let gliding = 0
  function glide(to, ms = 380) {
    const from = interaction.state.get().camera,
      began = performance.now(),
      turn = ++gliding
    if (interaction.state.get().reduceMotion || ms <= 0) {
      interaction.setCamera(to)
      return Promise.resolve()
    }
    return new Promise(resolve => {
      const frame = now => {
        if (turn !== gliding) return resolve()
        const t = Math.min(1, Math.max(0, (now - began) / ms)),
          k = 1 - Math.pow(1 - t, 4),
          z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * k)
        // The middle of the view goes in a straight line while the size changes evenly to the eye.
        const { w, h } = interaction.state.get().viewport,
          mid = c => ({ x: w / 2 / c.z - c.x, y: h / 2 / c.z - c.y }),
          a = mid(from),
          b = mid(to)
        const s = Math.abs(to.z - from.z) < 1e-4 ? k : (1 / z - 1 / from.z) / (1 / to.z - 1 / from.z)
        interaction.setCamera(t === 1 ? to : { x: w / 2 / z - (a.x + (b.x - a.x) * s), y: h / 2 / z - (a.y + (b.y - a.y) * s), z })
        t < 1 ? view.requestAnimationFrame(frame) : resolve()
      }
      view.requestAnimationFrame(frame)
    })
  }
  const stopGlide = () => {
    gliding++
  }
  for (const type of ['pointerdown', 'wheel']) slot.addEventListener(type, stopGlide, { capture: true, passive: true })
  const letGo = () => {
    stopGlide()
    for (const type of ['pointerdown', 'wheel']) slot.removeEventListener(type, stopGlide, { capture: true })
  }
  // Where the camera must be for a box to fill the view between these edges.
  function fitted(box, { top = 72, right = 48, bottom = 96, left = 48, max = 1.2 } = {}) {
    const { w, h } = interaction.state.get().viewport,
      z = Math.min(max, Math.max(0.05, Math.min((w - left - right) / Math.max(1, box.w), (h - top - bottom) / Math.max(1, box.h))))
    return { z, x: (left + (w - left - right) / 2) / z - box.x - box.w / 2, y: (top + (h - top - bottom) / 2) / z - box.y - box.h / 2 }
  }
  const inView = (box, room = 24) => {
    const { camera, viewport } = interaction.state.get(),
      a = canvasToScreen(box, camera)
    return a.x >= room && a.y >= room + 32 && a.x + box.w * camera.z <= viewport.w - room && a.y + box.h * camera.z <= viewport.h - 76
  }
  const reveal = (ids, options) => {
    const box = union(ids.map(boxOf).filter(Boolean))
    if (box && (options?.always || !inView(box))) return glide(fitted(box, options))
    return Promise.resolve()
  }
  return { glide, fitted, inView, reveal, letGo }
}
