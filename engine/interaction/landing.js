import { clamp, distance, nearestOn } from './connection-coordinates.js'

// Where on an object an end is put that is aimed at a place on it, from the isolated
// legacy editor (2026-12-01, K04, K09, L03-L10): where the pointer is, or in the
// middle if that is less than 15% of the shorter side of its box away. That is a
// length on the board taken for one on the screen, at any zoom, of 4 to 16 pixels.
// On a line or a pen line the place on it that is closest. With Alt always where the
// pointer is.
const reach = ({ w, h }, most) => Math.min(Math.max(Math.min(w, h) * .15, 4), most)
const middle = Object.freeze({ x: .5, y: .5 })
const along = (value, from, size) => size ? clamp((value - from) / size) : 0

export const centred = Object.freeze({ anchor: middle, snap: 'center' })
export function landing({ bounds, open, lines }, point, { exact, zoom }) {
  const on = ({ x, y }, snap) => ({ anchor: { x: along(x, bounds.x, bounds.w), y: along(y, bounds.y, bounds.h) }, snap })
  if (exact) return on(point, 'none')
  if (open) return on(nearestOn(lines[0], point).point, 'edge')
  const centre = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
  return distance(point, centre) * zoom < reach(bounds, 16) ? centred : on(point, 'none')
}
