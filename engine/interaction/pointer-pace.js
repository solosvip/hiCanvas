import { distance } from './connection-coordinates.js'

// How fast a pointer is, in screen pixels per millisecond. What it did counts half as
// much every 16 of them, as in the isolated legacy editor (L11): a flick from a rest
// takes two or three moves to be a fast one.
const half = 16
export function createPace({ time, point }) {
  let last = { time, point }, speed = 0
  return {
    add({ time, point }) {
      const span = Math.max(1, time - last.time), kept = 2 ** (-span / half)
      speed = speed * kept + distance(last.point, point) / span * (1 - kept)
      last = { time, point }
    },
    get speed() { return speed },
  }
}
