// How long the English layout check waits (#733). Its steps are the readings checks' steps, with their waits
// written to the moments the old readings were taken at; this check reads no moments, only the page once a step
// has done what it does. So a wait here ends as soon as the page has nothing left that would have happened within
// it. What it saves is kept count of: the whole waits' clock is that much ahead, and before the page is read or
// given input, the timers run out on that clock are let run (a hint due 700 ms after a key, say).
export const quiet = 80
// A wait this long stays whole: it is written for what the page gives no sign of doing (the screenshot taken
// before a request is sent, which its refusal then follows).
export const long = 2000

// Added to the page before it loads: it keeps note of the timers and the requests the page is waiting on.
// `saved` is how far ahead the whole waits' clock is. A request unanswered for 2 s is one held open (a stream),
// not waited for.
export const pendingScript = `(() => {
  if (window !== window.top) return
  const due = new Map(), asked = new Set(), set = window.setTimeout, clear = window.clearTimeout, ask = window.fetch
  // behind: the saving as it stood when a timer was set, which that timer is not ahead by. Not yet told it (a page
  // just loaded), a timer takes what it is told first.
  let last = performance.now(), behind, leaving = false
  const stir = () => { last = performance.now() }
  // A request held back until released, so that what the page shows while it waits is read every time.
  let hold = null
  const held = []
  window.__hold = part => { hold = part }
  window.__release = () => { hold = null; held.splice(0).forEach(go => go()) }
  window.addEventListener('beforeunload', () => { leaving = true })
  window.setTimeout = (run, ms, ...rest) => {
    if (typeof run !== 'function') return set.call(window, run, ms, ...rest)
    const id = set.call(window, (...args) => { due.delete(id); stir(); run(...args) }, ms, ...rest)
    due.set(id, { at: performance.now() + (Number(ms) || 0), behind })
    return id
  }
  window.clearTimeout = id => { due.delete(id); clear.call(window, id) }
  window.fetch = (...args) => {
    const one = { at: performance.now() }
    asked.add(one); stir()
    const send = () => ask.apply(window, args).finally(() => { asked.delete(one); stir() })
    return hold && String(args[0]?.url ?? args[0]).includes(hold) ? new Promise(go => held.push(go)).then(send) : send()
  }
  const asking = () => [...asked].some(one => performance.now() - one.at < 2000)
  // Due by end, or within what has been saved since it was set.
  const owed = (end, saved) => [...due.values()].some(timer => timer.at <= end + Math.max(0, saved - timer.behind))
  const told = saved => {
    behind = saved
    for (const timer of due.values()) timer.behind ??= saved
  }
  // Until nothing is owed at end and the page is done, or until cap (longer only for what is owed).
  const wait = (quiet, saved, most, end, cap) => new Promise(done => {
    const start = performance.now()
    const seen = new MutationObserver(stir)
    seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    const moving = () => document.getAnimations()
      .some(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity)
    const check = () => {
      const now = performance.now(), pending = owed(end, saved)
      if (moving()) stir()
      const waiting = leaving || document.readyState !== 'complete' || asking()
      if ((now >= cap && (asking() || !pending)) || (!waiting && !pending && now - Math.max(last, start) >= quiet)) {
        behind = Math.max(0, saved + most - (now - start))
        seen.disconnect()
        return done()
      }
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  // A wait of most ms.
  window.__settle = (most, quiet, saved) => {
    told(saved)
    const by = performance.now() + most
    return wait(quiet, saved, most, by, by)
  }
  // Before a look or an input. A request still unanswered is left so: the page is read as it waits.
  window.__pay = (quiet, saved) => {
    told(saved)
    const now = performance.now()
    return owed(now, saved) && !asking() ? wait(quiet, saved, 0, now, now + saved) : Promise.resolve()
  }
})()`

// The WebKit driver (webkit-driver.mjs) made to wait that way, its waits after a click or a key included, with
// `pay` to call before the page is read. While a mouse button is held a wait stays whole: what a held press does
// is timed by frames (a long press, scrolling at the edge), which leave nothing to wait on. Two presses on one
// spot within 400 ms count as a double click (engine/interaction/click-count.js), so presses that the whole
// waits would have set further apart than that are still set further apart. The gap is counted from when a press
// has gone to the page: sent late, as on a busy machine just after a page opens, it would otherwise be a double
// click with the next, which opens a text on the board (#812).
export function paced(driver, { now = () => performance.now() } = {}) {
  const sleep = driver.wait, mouse = driver.mouse, double = driver.doubleClick, key = driver.key, cdp = driver.cdp
  // `saved`: how much shorter the waits have been than asked, so far.
  let held = false, press = null, saved = 0
  // Runs a wait in the page; false if the page went away under it (a step that loads it again).
  const inPage = script => driver.aside(script).then(() => true, () => false)
  const rest = async ms => {
    if (held || ms <= quiet || ms >= long) return sleep(ms)
    const from = now()
    // Gone, the wait stays whole.
    if (!await inPage(`window.__settle(${ms}, ${quiet}, ${Math.round(saved)})`)) return sleep(Math.max(0, ms - (now() - from)))
    saved = Math.max(0, saved + ms - (now() - from))
  }
  const pay = async () => {
    if (held || saved < 1) return
    const from = now()
    await inPage(`window.__pay(${quiet}, ${Math.round(saved)})`)
    saved = Math.max(0, saved - (now() - from))
  }
  const apart = async (x, y) => {
    if (!press || Math.hypot(x - press.x, y - press.y) >= 16) return
    const gap = now() - press.at
    if (gap < 420 && gap + saved - press.saved > 400) await sleep(420 - gap)
  }
  driver.mouse = async (type, x, y, extra) => {
    if (type !== 'mouseReleased') await pay()
    if (type === 'mousePressed') { await apart(x, y); held = true }
    if (type === 'mouseReleased') held = false
    const sent = await mouse(type, x, y, extra)
    if (type === 'mousePressed') press = { x, y, at: now(), saved }
    return sent
  }
  driver.doubleClick = async (x, y) => {
    await pay(); await apart(x, y)
    await double(x, y)
    press = { x, y, at: now(), saved }
  }
  driver.key = async (...args) => { await pay(); return key(...args) }
  driver.cdp = async (method, ...args) => { if (method.startsWith('Input.')) await pay(); return cdp(method, ...args) }
  driver.wait = driver.rest = rest
  driver.pay = pay
  return driver
}
