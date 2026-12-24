import { useEffect } from 'react'
import { outlineRest } from './text-outline.js'

// Which of the pages in frames are drawn at the size they show while the board is zoomed in (content-channel/sharp.js
// says how). What moves in one is then drawn by the main thread frame by frame, so of all that is in sight there is to
// be only so much. Measured in the app's own window with ten pages on the board (a cloud Mac, #847, 2026-12-23), the
// main thread's time for each frame: 2 to 3 ms as the pages have it, 6 to 7 with the limit at 30 (once 10), 9 to 17
// with it at 100.
export const MOVING = 30
const WHATEVER = Number.MAX_SAFE_INTEGER
// A few things may be a lot to draw too, a large blur that drifts. The board halts where half its frames take longer than
// this, in milliseconds, each time it is looked at: for so long, so many times in turn. Once does not tell: the machine may
// be busy with something else for a moment.
const SLOW = 25
export const LOOK = 500, LOOKS = 3

// How far a page is from the middle of the window, nothing where it lies over it; null where it is out of sight.
const short = (from, to, at) => Math.max(from - at, at - to, 0)
export function fromMiddle({ left, top, right, bottom }, { innerWidth: width, innerHeight: height }) {
  if (right <= 0 || left >= width || bottom <= 0 || top >= height) return null
  return Math.hypot(short(left, right, width / 2), short(top, bottom, height / 2))
}

// A page is drawn that way as a whole or not at all: the nearest to the middle of the window first, that one whatever
// moves in it, the others as long as they fit. This is settled once the board has come to rest, a page a frame; while
// it is on the move nothing changes, and a page that fits still is left alone.
// `zoom()`: how large the board shows; `touch(element)`: called once the page in this frame is drawn another way.
export function createSharpPages(host, zoom, touch = () => {}) {
  const pages = new Set()
  // `own`: how long a frame was seen to take here with no page drawn that way, where that was long.
  let round = 0, timer = null, busy = false, news = false, own = 0
  // The watch is on this side: in a frame from elsewhere that nobody has clicked in, WebKit calls back for every other
  // frame only (27.2), so that each page would find itself slow.
  const frame = () => new Promise(done => host.requestAnimationFrame(done))
  const isSlow = pace => pace > Math.max(SLOW, own * 1.5)

  async function ask(page, most) {
    page.sharp = most !== undefined
    page.moving = 0
    try {
      const moving = await page.channel.request('sharp', most)
      page.sharp = moving !== undefined
      page.moving = moving ?? 0
    } catch { /* It is gone, or too busy to say. */ }
  }
  function inSight() {
    const found = [...pages].map(page => ({ page, far: fromMiddle(page.element.getBoundingClientRect(), host) }))
    return found.filter(({ far }) => far !== null).sort((one, other) => one.far - other.far).map(({ page }) => page)
  }

  // How long the middle one takes of the frames drawn in `time`, both in milliseconds. One that is long by itself is no
  // matter: a page just changed is drawn anew, and out of sight nothing is drawn at all.
  function* pace(time) {
    const gaps = []
    for (let from = yield frame(), last = from; last - from < time || gaps.length < 5;) {
      const now = yield frame()
      gaps.push(now - last)
      last = now
    }
    return gaps.sort((one, other) => one - other)[gaps.length >> 1]
  }
  function* halts() {
    for (let i = 0; i < LOOKS; i++) {
      const now = yield* pace(LOOK)
      if (!isSlow(now)) { own = Math.min(own, now); return false }
    }
    return true
  }
  function* choose() {
    const near = zoom() > 1 ? inSight() : []
    for (const page of pages) {
      if (!page.sharp || near.includes(page)) continue
      yield frame()
      yield ask(page)
    }
    const able = near.filter(page => !page.halting)
    let left = MOVING
    for (const page of able) {
      yield frame()
      yield ask(page, page === able[0] ? WHATEVER : left)
      if (page.doubted && page.moving) {
        page.halting = yield* halts()
        page.doubted = false
        if (page.halting) yield ask(page)
      }
      left = Math.max(0, left - page.moving)
    }
  }
  const moving = () => [...pages].filter(page => page.sharp && page.moving)
  // Where the board halts with them they are all given back. Halts it no more, they are taken one by one, and who makes it
  // halt again is left as it is from then on. Is it as slow all the same, it is not for them, but the machine's own pace
  // (saving power it draws half as often).
  function* settle() {
    yield* choose()
    if (!moving().length || !(yield* halts())) return
    const doubted = moving()
    for (const page of doubted) page.doubted = true
    for (const page of doubted) yield ask(page)
    const without = yield* pace(LOOK)
    if (isSlow(without)) {
      own = without
      for (const page of doubted) page.doubted = false
    }
    yield* choose()
  }
  // One step after the other, and none any more once the board has moved.
  async function run() {
    const mine = round
    timer = null; busy = true
    do {
      news = false
      const steps = settle()
      for (let step = steps.next(); !step.done;) {
        const got = await step.value
        if (mine !== round) return
        step = steps.next(got)
      }
    } while (news)
    busy = false
  }
  function moved() {
    round++
    clearTimeout(timer)
    busy = false
    timer = pages.size ? setTimeout(run, outlineRest) : null
  }
  // Something begins to move in it, or it is drawn the other way.
  function drawn({ element }) {
    touch(element)
    news = true
    if (!busy && !timer) void run()
  }
  return {
    // The board shows another part of it, or is zoomed.
    moved,
    // `channel`: the page's (content-channel/), `element`: its frame. Returns what takes it off again.
    add(channel, element) {
      const page = { channel, element, sharp: false, moving: 0, doubted: false, halting: false }, off = channel.subscribeDrawn(() => drawn(page))
      pages.add(page)
      moved()
      return () => {
        off()
        pages.delete(page)
        if (page.sharp) void ask(page)
        moved()
      }
    },
    stop() { round++; clearTimeout(timer) },
  }
}

export function useSharpPage({ scene, channel, frame }) {
  useEffect(() => channel && frame.current ? scene.sharpPages?.add(channel, frame.current) : undefined, [scene, channel])
}
