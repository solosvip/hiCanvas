import { atom, react } from '@tldraw/state'
import { outlineRest } from './text-outline.js'

// How many points of the screen a unit of the board covers, for the pictures to be drawn from copies that fit
// (./picture-copies.js). While the camera zooms it changes only at every half doubling, ahead of the zoom, so that a
// board of a thousand pictures is not asked at each frame, and `moving` says that nothing need be made smaller yet,
// and which way it goes, 'in' or 'out'; once the camera has rested it is exact. A window taken to another screen has
// other points.
export const ahead = scale => 2 ** (Math.ceil(Math.log2(scale) * 2 - 1e-9) / 2)
export function createPictureScale(camera, window) {
  const points = () => camera.get().z * (window?.devicePixelRatio || 1)
  const scale = atom('picture scale', { points: points(), moving: false }, { isEqual: (a, b) => a.points === b.points && a.moving === b.moving })
  let timer, last = scale.get().points, screen
  const rested = () => scale.set({ points: last = points(), moving: false })
  const stop = react('picture scale', () => {
    const now = points(), moving = now > last ? 'in' : 'out'
    if (now === last) return
    last = now
    window.clearTimeout(timer)
    timer = window.setTimeout(rested, outlineRest)
    scale.set({ points: ahead(last), moving })
  })
  const watch = () => {
    screen?.removeEventListener('change', moved)
    screen = window?.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`)
    screen?.addEventListener('change', moved)
  }
  const moved = () => { watch(); rested() }
  watch()
  return { scale, dispose() { stop(); window?.clearTimeout(timer); screen?.removeEventListener('change', moved) } }
}
