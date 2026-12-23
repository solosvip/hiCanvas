import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { playOnSpace } from '../renderer/video-space.js'

// A board video with its own controls on. `native` is what the engine's controls do with Space:
// Chromium's play or pause the video on the press, WebKit's do nothing (#651).
class Video extends EventTarget {
  constructor(native) { super(); this.native = native; this.paused = true; this.muted = true; this.volume = 1 }
  play() { this.paused = false; this.dispatchEvent(new Event('play')); return Promise.resolve() }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')) }
  key(type, key = ' ', init = {}) {
    const plain = { key, repeat: false, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }
    const event = Object.assign(new Event(type, { cancelable: true }), plain, init)
    this.dispatchEvent(event)
    // The engine's own handling comes after the page's listeners, unless the page prevented it.
    if (type === 'keydown' && key === ' ' && this.native && !event.defaultPrevented && !init.repeat) this.paused ? this.play() : this.pause()
  }
  press(key = ' ', init) { this.key('keydown', key, init); this.key('keyup', key, init) }
}

// Callbacks put off "until after the press" run when the test says so.
function later() {
  const queue = []
  return { put: callback => queue.push(callback), run: () => { while (queue.length) queue.shift()() } }
}

test('WebKit 自带的视频控件不接空格：按一下播放，再按一下暂停（#651）', () => {
  const video = new Video(false), after = later()
  playOnSpace(video, after.put)
  video.press(); after.run()
  assert.equal(video.paused, false)
  video.press(); after.run()
  assert.equal(video.paused, true)
})

test('Chromium 的控件自己接了空格，就不再多切一次（在 Chrome 里打开画板时）', () => {
  const video = new Video(true), after = later()
  playOnSpace(video, after.put)
  video.press(); after.run()
  assert.equal(video.paused, false)
  video.press(); after.run()
  assert.equal(video.paused, true)
})

test('空格按下的是控件上的按钮（点到了），视频不动', () => {
  const video = new Video(false), after = later()
  playOnSpace(video, after.put)
  video.key('keydown')
  video.key('keyup')
  // A button of the controls answers Space on its release, with a click that reaches the video.
  video.dispatchEvent(new Event('click'))
  after.run()
  assert.equal(video.paused, true)
  video.key('keydown')
  video.key('keyup')
  video.muted = false; video.dispatchEvent(new Event('volumechange'))
  after.run()
  assert.equal(video.paused, true)
})

test('别的键、带修饰键的空格、按住不放的重复都不管', () => {
  const video = new Video(false), after = later()
  playOnSpace(video, after.put)
  video.press('k'); after.run()
  for (const held of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey']) { video.press(' ', { [held]: true }); after.run() }
  assert.equal(video.paused, true)
  // Held down, Space repeats its press: one play when it is let go, not one each time.
  video.key('keydown'); video.key('keydown', ' ', { repeat: true }); video.key('keydown', ' ', { repeat: true }); video.key('keyup')
  after.run()
  assert.equal(video.paused, false)
  // A release whose press was not seen (it began elsewhere) does nothing.
  video.key('keyup'); after.run()
  assert.equal(video.paused, false)
})

test('收起控件后不再接空格', () => {
  const video = new Video(false), after = later()
  const stop = playOnSpace(video, after.put)
  stop()
  video.press(); after.run()
  assert.equal(video.paused, true)
})
