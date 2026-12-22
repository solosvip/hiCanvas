import { distance } from './connection-coordinates.js'

// How fast a pointer is, in screen pixels per millisecond. What it did counts half as
// much every 16 of them, as in the isolated legacy editor (L11): a flick from a rest
// takes two or three moves to be a fast one.
// A frame says where the pointer still is. A move that is heard of after a frame but happened
// before it is measured from the move before that frame: there was no such rest (#752).
const half = 16
export function createPace({ time, point }) {
  let last = { time, point, speed: 0 }, moved = last
  return {
    add({ time, point }) {
      const still = distance(last.point, point) === 0
      if (still && time <= last.time) return
      const from = time < last.time ? moved : last, span = Math.max(1, time - from.time), kept = 2 ** (-span / half)
      last = { time, point, speed: from.speed * kept + distance(from.point, point) / span * (1 - kept) }
      if (!still) moved = last
    },
    get speed() { return last.speed },
  }
}
