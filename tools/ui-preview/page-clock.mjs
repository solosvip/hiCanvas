// The page's own clock, let run ahead of the wall's while the page has nothing under way (#886). The steps of the
// readings and of the English layout wait as long as a person would leave between two things (a hint comes 700 ms
// after the pointer, a list fades in over 150), and that made up nearly all of the time the checks took. What such a
// wait waits for is all on the page's clock: its timers and its movements. So once the page is at rest the clock goes
// straight to the next of them, that is let happen and the page come to rest again, and so on to the wait's end: the
// same things in the same order, each at the time it would have been, only the standing still in between left out.
// What is under way of itself (a request, a loop of frames, a page being read) takes the time it takes.
import { underWay } from './under-way.mjs'

// Runs in the page before any script of its own. Only the window's own page: a frame in it keeps the wall's time.
function pageClock(underWay) {
  if (window !== window.top) return
  const wall = {
    now: performance.now.bind(performance), set: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window),
    frame: window.requestAnimationFrame.bind(window), unframe: window.cancelAnimationFrame.bind(window), ask: window.fetch.bind(window),
  }
  // ahead: how far the page's clock is ahead. stirs: counts whatever happens in the page; at the count `rested` it was
  // seen at rest. changed: when it last changed or moved, by its own clock.
  let ahead = 0, stirs = 0, rested = -1, changed = 0, change = null, last = 0, leaving = false
  const reach = 30
  const now = () => wall.now() + ahead
  const stir = () => { stirs++ }

  // Timers, each known by the time it is due.
  const timers = new Map()
  const arm = (id, timer) => {
    wall.clear(timer.wall)
    timer.wall = wall.set(() => {
      stir()
      if (timer.every) { timer.at += timer.every; arm(id, timer) } else timers.delete(id)
      timer.run()
    }, timer.at - now())
  }
  const add = (every, run, ms, args) => {
    const id = ++last, wait = Math.max(0, Number(ms) || 0)
    const timer = { at: now() + wait, every: every && Math.max(4, wait), run: () => typeof run === 'function' ? run.apply(window, args) : window.eval(run) }
    timers.set(id, timer)
    arm(id, timer)
    return id
  }
  const drop = id => {
    wall.clear(timers.get(Number(id))?.wall)
    timers.delete(Number(id))
  }
  window.setTimeout = (run, ms, ...args) => add(0, run, ms, args)
  window.setInterval = (run, ms, ...args) => add(1, run, ms, args)
  window.clearTimeout = window.clearInterval = drop

  // Frames asked for and not yet drawn.
  const frames = new Set()
  window.requestAnimationFrame = run => {
    const id = wall.frame(at => { frames.delete(id); stir(); run(at + ahead) })
    frames.add(id)
    return id
  }
  window.cancelAnimationFrame = id => { frames.delete(id); wall.unframe(id) }

  // Every way the page can ask the time.
  const RealDate = window.Date, realToday = RealDate.now.bind(RealDate)
  performance.now = now
  RealDate.now = () => Math.floor(realToday() + ahead)
  window.Date = new Proxy(RealDate, {
    construct: (target, args, made) => Reflect.construct(target, args.length ? args : [RealDate.now()], made),
    apply: target => new target(RealDate.now()).toString(),
  })
  // An event's time is read as it comes (the app keeps the number, not the event): one read later would say that later time.
  const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp')
  Object.defineProperty(Event.prototype, 'timeStamp', { ...stamp, get() { return stamp.get.call(this) + ahead } })

  // Requests on their way, their answers read. One unanswered for 2 s is one held open (a stream), not waited for;
  // nor is one held back here until released, so that what the page shows meanwhile is read every time.
  const asked = new Set(), held = []
  let hold = null
  const under = (promise, most = 2000) => {
    const one = { until: wall.now() + most }
    asked.add(one)
    stir()
    const over = () => { asked.delete(one); stir() }
    promise.then(over, over)
    return promise
  }
  window.fetch = (...args) => {
    const send = () => under(wall.ask(...args))
    return hold && String(args[0]?.url ?? args[0]).includes(hold) ? new Promise(go => held.push(go)).then(send) : send()
  }
  for (const name of ['json', 'text', 'arrayBuffer', 'blob']) {
    const read = Response.prototype[name]
    Response.prototype[name] = function () { return under(read.call(this)) }
  }
  const asking = () => [...asked].some(one => wall.now() < one.until)
  const loading = () => [...document.images].some(image => !image.complete && image.loading !== 'lazy')

  // What stirs the page: what a person does, what changes in it, and work it leaves itself for after a frame.
  for (const type of ['pointermove', 'pointerdown', 'pointerup', 'click', 'contextmenu', 'wheel', 'keydown', 'keyup', 'input',
    'focusin', 'focusout', 'scroll', 'load', 'error', 'transitionrun', 'animationstart', 'resize', 'message']) {
    window.addEventListener(type, stir, { capture: true, passive: true })
  }
  window.addEventListener('beforeunload', () => { leaving = true })
  // What the page asks a page or a film in a frame is on its way until the message with its number is back, or it is
  // called off: the frame works by the wall's time, and the page's own time limit must not be skipped to before it can.
  // A film told to play, pause, move or be quiet says how it is now a moment after it has answered: that is waited for too.
  const post = MessagePort.prototype.postMessage, talks = new WeakMap(), film = ['play', 'pause', 'seek', 'mute']
  const answered = (port, id) => {
    const talk = talks.get(port) ?? new Map()
    for (const [one, done] of talk) if (id === undefined || one === id) { talk.delete(one); done() }
  }
  const request = (port, id, command) => {
    if (!talks.has(port)) {
      talks.set(port, new Map())
      port.addEventListener('message', ({ data }) => {
        if (data?.type === 'status') answered(port, 'status')
        else if (data?.id !== undefined && data.stage === undefined) answered(port, data.id)
      })
    }
    const talk = talks.get(port)
    under(new Promise(done => talk.set(id, done)), 10000)
      .then(() => { if (film.includes(command) && !talk.has('status')) under(new Promise(done => talk.set('status', done)), 1000) })
  }
  // What the page posts to itself is on its way until it arrives, which on a busy machine takes longer than a frame:
  // React leaves what it has yet to do that way (a panel that has sent its pictures says so, then takes them out).
  // Only to an end heard from here before: the other end of one given to a frame hears nothing in this page.
  const ends = new WeakMap(), coming = new WeakMap()
  window.MessageChannel = class extends window.MessageChannel {
    constructor() {
      super()
      for (const [end, other] of [[this.port1, this.port2], [this.port2, this.port1]]) {
        ends.set(end, other)
        end.addEventListener('message', () => { if (coming.has(end)) coming.get(end).shift()?.(); else coming.set(end, []) })
      }
    }
  }
  MessagePort.prototype.postMessage = function (...args) {
    const { type, id, command } = args[0] ?? {}, arrivals = coming.get(ends.get(this))
    stir()
    if (arrivals) under(new Promise(done => arrivals.push(done)))
    if (type === 'request') request(this, id, command)
    if (type === 'cancel') answered(this, id)
    if (type === 'close') answered(this)
    return post.apply(this, args)
  }
  new MutationObserver(records => { stir(); changed = now(); change = records.at(-1) })
    .observe(document, { subtree: true, childList: true, attributes: true, characterData: true })

  // Movements that end: those that loop for ever are left out of what is waited for, but keep time too.
  const moving = () => document.getAnimations().filter(one => one.playState === 'running' && one.playbackRate > 0 && one.currentTime !== null)
  const endOf = one => one.effect?.getComputedTiming().endTime ?? Infinity
  const ending = () => moving().filter(one => endOf(one) !== Infinity)
  const left = one => (endOf(one) - one.currentTime) / one.playbackRate
  const next = () => Math.min(Infinity, ...[...timers.values()].map(timer => timer.at), ...moving().map(one => now() + left(one)))

  const skip = ms => {
    if (!(ms > 0)) return
    const moved = ending().length > 0
    for (const one of moving()) one.currentTime += (ms + 0.01) * one.playbackRate
    ahead += ms
    // What moved is on the page as it is now only once a frame is drawn: read before, it stands where it was (#886).
    if (moved) { changed = now(); stir() }
    // Those now due go off by themselves, in the order they were due.
    for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) arm(id, timer)
  }

  // A frame drawn and what it left to do begun; a page that is not shown draws none.
  const drawn = () => new Promise(done => { wall.frame(() => wall.set(done, 0)); wall.set(done, 500) })
  const busy = () => frames.size > 0 || leaving || document.readyState !== 'complete' || asking() || loading() || due()
  // Timers whose time has come go off before the next frame: once those waiting have had their turn.
  const due = () => [...timers.values()].some(timer => timer.at <= now())
  const rung = () => new Promise(done => wall.set(done, 0))
  // Until a whole frame has gone by with nothing in it, or until `end` on the page's clock.
  const rest = async end => {
    while (rested !== stirs || busy()) {
      if (due()) { await rung(); if (now() >= end) return; continue }
      const before = stirs
      await drawn()
      if (ending().length) changed = now()
      if (before === stirs && !busy()) { rested = stirs; return }
      if (now() >= end) return
    }
  }

  window.__clock = {
    // Lets ms pass, and what is due within `reach` of its end happen too: asked by the wall's clock the page has
    // that much longer before it hears what comes next, so a movement as long as the wait is always over by then.
    // `told`: a script has been run in the page since, and what it set going may not have stirred it yet.
    async pass(ms, told) {
      if (told) stir()
      const end = now() + ms, last = end + reach
      for (let until = end; ;) {
        await rest(until)
        const due = next()
        if (due > last || now() >= last) { skip(end - now()); return }
        until = Math.max(end, due + reach)
        skip(due - now())
      }
    },
    // Until the page has neither changed nor moved for `quiet` ms from now: true then; after `most`, what it is at.
    async still(quiet, most, told) {
      if (told) stir()
      changed = now()
      for (const end = now() + most; ;) {
        await rest(end)
        // What is moving yet is quiet that long after its end.
        const quietAt = Math.max(changed, ...ending().map(one => now() + left(one))) + quiet
        const until = Math.min(end, quietAt), due = next()
        if (due > until || now() >= until) { skip(until - now()); return quietAt <= end || underWay(ending(), change) }
        skip(due - now())
      }
    },
    hold(part) { hold = part },
    release() { hold = null; held.splice(0).forEach(go => go()) },
  }
}
export const clockScript = `(${pageClock})(${underWay})`

// The WebKit driver (webkit-driver.mjs) made to wait by that clock: waits one after the other are put together, and
// pass just before the next thing is asked of the page. `sleep` waits by the wall, for what goes on beside the page (a
// scroll the system carries on, a film).
export function onPageClock(driver) {
  const { aside, wait: sleep } = driver
  let owed = 0, told = false
  // A page on its way to another address answers nothing: the new one is waited for, and lets the time pass.
  const inPage = async script => {
    for (const until = Date.now() + 30000; ; await sleep(50)) {
      try { return await aside(script) } catch (error) { if (Date.now() >= until) throw error }
    }
  }
  const settle = async () => {
    const ms = owed, ran = told
    owed = 0
    if (!ms) return
    told = false
    await inPage(`window.__clock.pass(${ms}, ${ran})`)
  }
  for (const name of ['run', 'aside', 'mouse', 'key', 'doubleClick', 'cdp']) {
    const act = driver[name]
    driver[name] = async (...args) => {
      await settle()
      told ||= name === 'run' || name === 'aside'
      return act(...args)
    }
  }
  driver.wait = driver.rest = async ms => { owed += ms }
  driver.sleep = async ms => { await settle(); await sleep(ms) }
  driver.still = async ({ quiet, most }) => {
    await settle()
    const ran = told
    told = false
    return inPage(`window.__clock.still(${quiet}, ${most}, ${ran})`)
  }
  return driver
}
