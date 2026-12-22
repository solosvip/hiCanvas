import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { drawPausedFrame } from '../renderer/video-frame.js'

// A board video as each engine loads it with preload=metadata (read in Playwright, 2026-12-10, #661).
// WebKit stops at the metadata: progress, suspend and loadedmetadata come together, ready 1 and idle,
// and nothing is drawn until the video is asked for a time. Chromium goes idle before the metadata
// (ready 0) and has its frame by loadedmetadata (ready 4). `seeks` holds each time it was asked for.
class Video extends EventTarget {
  constructor() { super(); this.paused = true; this.seeking = false; this.readyState = 0; this.networkState = 2; this.at = 0; this.seeks = [] }
  get currentTime() { return this.at }
  set currentTime(value) { this.seeks.push(value); this.at = value; this.seeking = true }
  fire(type, readyState = this.readyState, networkState = this.networkState) {
    Object.assign(this, { readyState, networkState })
    this.dispatchEvent(new Event(type))
  }
  webkit() { for (const type of ['progress', 'suspend', 'loadedmetadata']) this.fire(type, 1, 1) }
  chromium() { this.fire('suspend', 0, 1); for (const type of ['loadedmetadata', 'loadeddata', 'canplay']) this.fire(type, 4, 1) }
}

test('WebKit 停在元数据、什么也没画的暂停视频：问一次它现在的位置，让它画出这一帧（#661）', () => {
  const video = new Video()
  drawPausedFrame(video)
  video.webkit()
  assert.deepEqual(video.seeks, [0])
  // The frame drawn, or not: it is asked once, never again.
  video.seeking = false
  video.fire('suspend', 1, 1)
  assert.deepEqual(video.seeks, [0])
})

test('存了进度的视频问的是它所在的位置，不拉回开头', () => {
  const video = new Video()
  video.at = .05
  drawPausedFrame(video)
  video.webkit()
  assert.deepEqual(video.seeks, [.05])
})

test('Chromium 自己画出第一帧：一下也不问（在 Chrome 里打开画板时）', () => {
  const video = new Video()
  drawPausedFrame(video)
  video.chromium()
  video.fire('suspend', 4, 1)
  assert.deepEqual(video.seeks, [])
})

test('还在读的、在播的、正跳到存档进度的，都不问', () => {
  const loading = new Video()
  drawPausedFrame(loading)
  loading.fire('loadedmetadata', 1, 2)
  assert.deepEqual(loading.seeks, [])
  // Gone idle later with still no frame: asked then.
  loading.fire('suspend', 1, 1)
  assert.deepEqual(loading.seeks, [0])

  const playing = new Video()
  drawPausedFrame(playing)
  playing.paused = false
  playing.webkit()
  assert.deepEqual(playing.seeks, [])

  const seeking = new Video()
  drawPausedFrame(seeking)
  seeking.seeking = true
  seeking.webkit()
  assert.deepEqual(seeking.seeks, [])
})

test('元数据已经到了才接上的，当场就问；拿掉之后不再听', () => {
  const ready = new Video()
  Object.assign(ready, { readyState: 1, networkState: 1 })
  drawPausedFrame(ready)
  assert.deepEqual(ready.seeks, [0])

  const removed = new Video()
  drawPausedFrame(removed)()
  removed.webkit()
  assert.deepEqual(removed.seeks, [])
})
