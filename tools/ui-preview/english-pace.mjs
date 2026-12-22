// How long the English layout check waits (#733). Its steps are the readings checks' steps, with their waits
// written to the moments the old readings were taken at; this check reads no moments, only the page once a step
// has done what it does. So a wait here ends as soon as the page has nothing left that would have happened within
// it: no timer due by then, no request unanswered, nothing moving and nothing changed for `quiet` ms. It is
// never longer than the wait asked for.
export const quiet = 80

// Added to the page before it loads: it keeps note of the timers and the requests the page is waiting on, and
// gives `__settle(most, quiet)`. A request unanswered for 2 s is one held open (a stream), not waited for.
export const pendingScript = `(() => {
  if (window !== window.top) return
  const due = new Map(), asked = new Set(), set = window.setTimeout, clear = window.clearTimeout, ask = window.fetch
  let last = performance.now()
  const stir = () => { last = performance.now() }
  window.setTimeout = (run, ms, ...rest) => {
    if (typeof run !== 'function') return set.call(window, run, ms, ...rest)
    const id = set.call(window, (...args) => { due.delete(id); stir(); run(...args) }, ms, ...rest)
    due.set(id, performance.now() + (Number(ms) || 0))
    return id
  }
  window.clearTimeout = id => { due.delete(id); clear.call(window, id) }
  window.fetch = (...args) => {
    const one = { at: performance.now() }
    asked.add(one); stir()
    return ask.apply(window, args).finally(() => { asked.delete(one); stir() })
  }
  window.__settle = (most, quiet) => new Promise(done => {
    const start = performance.now(), by = start + most
    const seen = new MutationObserver(stir)
    seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    const moving = () => document.getAnimations()
      .some(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity)
    const check = () => {
      const now = performance.now()
      if (moving()) stir()
      const waiting = [...asked].some(one => now - one.at < 2000) || [...due.values()].some(at => at <= by)
      if (now >= by || (!waiting && now - Math.max(last, start) >= quiet)) { seen.disconnect(); return done() }
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
})()`

// The WebKit driver (webkit-driver.mjs) made to wait that way, its waits after a click or a key included. While
// a mouse button is held a wait stays whole: what a held press does is timed by frames (a long press, scrolling
// at the edge), which leave nothing to wait on. Two presses on one spot within 400 ms count as a double click
// (engine/interaction/click-count.js), so presses that the whole waits would have set further apart than that are
// still set further apart.
export function paced(driver, { now = () => performance.now() } = {}) {
  const sleep = driver.wait, mouse = driver.mouse
  // `saved`: how much shorter the waits have been than asked, in all.
  let held = false, press = null, saved = 0
  const rest = async ms => {
    if (held || ms <= quiet) return sleep(ms)
    const from = now()
    await driver.run(`window.__settle(${ms}, ${quiet})`)
    saved += Math.max(0, ms - (now() - from))
  }
  driver.mouse = async (type, x, y, extra) => {
    if (type === 'mousePressed') {
      if (press && Math.hypot(x - press.x, y - press.y) < 16) {
        const gap = now() - press.at
        if (gap < 420 && gap + saved - press.saved > 400) await sleep(420 - gap)
      }
      press = { x, y, at: now(), saved }
      held = true
    }
    if (type === 'mouseReleased') held = false
    return mouse(type, x, y, extra)
  }
  driver.wait = driver.rest = rest
  return driver
}
