import { useEffect, useState } from 'react'
import { react } from '@tldraw/state'

// Whether a board with few shapes is held all the same while the camera moves (world.js), as one with many is, because
// it is seen not to keep up: pages drawn at the size they show, for one (sharp-pages.js), are drawn again at every frame
// of a zoom, 19 to 33 ms a frame with six dense ones where the held board takes 17 (a cloud Mac, #943). Only the frames
// that paid for a move are looked at: the camera moved before one is drawn, and the next comes as much later as that
// took. A look is the middle one of FRAMES of them. The board is held once LOOKS looks running took longer than SLOW ms:
// one slow look may be a hiccup, or pictures still being decoded. The first look held tells whether it helped. Where it
// did not, it is given up and not tried again: so goes a machine that draws every other frame, saving power.
export const SLOW = 20
export const FRAMES = 12
export const LOOKS = 3
// Frames after the board is held that are not counted: it is made a layer in them.
export const SKIP = 4
// Held, a look is to take this much of what one took before or less, unless it is no longer slow at all.
export const GAIN = .8

const middle = times => [...times].sort((one, other) => one - other)[times.length >> 1]

// Told how long each frame that paid for a move took, says whether the board is to be held from now on.
export function createJudge() {
  let held = false, settled = false, skip = 0, frames = [], slow = []
  return time => {
    if (settled) return held
    if (skip > 0) {
      skip--
      return held
    }
    if (frames.push(time) < FRAMES) return held
    const look = middle(frames)
    frames = []
    if (held) {
      settled = true
      held = look <= SLOW || look <= middle(slow) * GAIN
    } else if (look <= SLOW) slow = []
    else if (slow.push(look) === LOOKS) {
      held = true
      skip = SKIP
    }
    return held
  }
}

// `moved()` is said as the camera changes; `paid(time)` is then told how long the frame that drew it took, in ms.
export function watchMoves(host, paid) {
  let asked = null, moved = false, paying = false, last = 0
  function tick(now) {
    if (paying) paid(now - last)
    paying = moved
    moved = false
    last = now
    asked = paying ? host.requestAnimationFrame(tick) : null
  }
  return {
    moved() {
      moved = true
      asked ??= host.requestAnimationFrame(tick)
    },
    stop() {
      if (asked !== null) host.cancelAnimationFrame(asked)
      asked = null
    },
  }
}

// `many`: the board is held for the number of its shapes, and nothing is measured. A board is a page of its own, so
// what is found out here is found out again when it is opened again.
export function useKeepUp(camera, many) {
  const [judge] = useState(createJudge), [held, setHeld] = useState(false)
  useEffect(() => {
    if (many) return undefined
    const watch = watchMoves(window, time => setHeld(judge(time)))
    let first = true
    const stop = react('keep up', () => {
      camera.get()
      if (!first) watch.moved()
      first = false
    })
    return () => {
      stop()
      watch.stop()
    }
  }, [camera, many, judge])
  return held
}
