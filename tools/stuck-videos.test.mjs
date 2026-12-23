import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { askStuckVideosAgain } from './stuck-videos.mjs'

// A page with videos that answer, or not, as told; its clock goes on only when asked to.
function page() {
  const timers = new Map(), heard = []
  let now = 0, last = 0
  class HTMLMediaElement extends EventTarget {
    static NETWORK_LOADING = 2
    readyState = 0
    networkState = 0
    loads = 0
    #address = ''
    get src() { return this.#address }
    set src(value) { this.#address = value; this.load() }
    load() {
      this.loads++
      Object.assign(this, { readyState: 0, networkState: 2 })
      const event = new Event('loadstart')
      this.dispatchEvent(event)
      // One that stands in the page is heard by the document as well.
      if (this.inPage) for (const listener of heard) listener({ target: this })
    }
  }
  class HTMLVideoElement extends HTMLMediaElement {}
  class HTMLAudioElement extends HTMLMediaElement {}
  const world = {
    HTMLMediaElement, HTMLVideoElement, WeakMap, Object,
    document: { addEventListener: (type, listener, capture) => { if (type === 'loadstart' && capture) heard.push(listener) } },
    setTimeout: (run, wait) => { timers.set(++last, { run, at: now + wait }); return last },
    clearTimeout: id => { timers.delete(id) },
  }
  runInNewContext(`(${askStuckVideosAgain})()`, world)
  const pass = time => {
    now += time
    for (const [id, { run, at }] of [...timers]) if (at <= now) { timers.delete(id); run() }
  }
  return { pass, world, video: inPage => Object.assign(new HTMLVideoElement(), { inPage }), audio: () => new HTMLAudioElement() }
}

test('视频开始读以后一秒没动静就重读，直到有回音；页面里的和只在后台读尺寸的都管 (#899)', () => {
  for (const inPage of [true, false]) {
    const { pass, video } = page(), one = video(inPage)
    one.src = 'blob:one'
    assert.equal(one.loads, 1)
    pass(999)
    assert.equal(one.loads, 1)
    pass(1)
    assert.equal(one.loads, 2)
    // Stuck once more: asked once more. Then it answers, and is left alone.
    pass(1000)
    assert.equal(one.loads, 3)
    one.readyState = 1
    pass(5000)
    assert.equal(one.loads, 3)
  }
})

test('读得出来的、读坏的、不是视频的，都不重读 (#899)', () => {
  const { pass, video, audio } = page(), fine = video(true), broken = video(true), sound = audio()
  for (const one of [fine, broken, sound]) one.src = 'data:one'
  fine.readyState = 1
  // No source the browser can read.
  broken.networkState = 3
  pass(5000)
  assert.deepEqual([fine, broken, sound].map(one => one.loads), [1, 1, 1])
})

test('页面自己后来换掉计时器，量的还是真的一秒 (#899)', () => {
  const { pass, world, video } = page(), one = video(true)
  world.setTimeout = run => run()
  one.src = 'data:one'
  assert.equal(one.loads, 1)
  pass(1000)
  assert.equal(one.loads, 2)
})
