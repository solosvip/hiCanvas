import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { drawPausedFrame, retryStuckSeek } from '../renderer/video-frame.js'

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

test('画板存着位置的视频：直接问那个位置，停止装载和元数据谁先到都只跳一次（#802）', () => {
  // The listener the board already has for the metadata: it sends a video that is elsewhere.
  const board = video => video.addEventListener('loadedmetadata', () => { if (Math.abs(video.currentTime - 1.25) > .1) video.currentTime = 1.25 })
  for (const events of [['suspend', 'loadedmetadata'], ['loadedmetadata', 'suspend']]) {
    const video = new Video()
    board(video)
    drawPausedFrame(video, () => 1.25)
    for (const type of events) video.fire(type, 1, 1)
    assert.deepEqual(video.seeks, [1.25], events.join(' → '))
  }
})

test('存着的位置超过视频长度时问到末尾为止', () => {
  const video = new Video()
  video.duration = 4
  drawPausedFrame(video, () => 9)
  video.webkit()
  assert.deepEqual(video.seeks, [4])
})

// A video with a seek under way, and a clock the test winds by hand.
const watched = (state = {}) => {
  const video = Object.assign(new Video(), { seeking: true, readyState: 4, at: .5 }, state), timers = new Map()
  let next = 0
  const stop = retryStuckSeek(video, { later: look => { timers.set(++next, look); return next }, forget: id => timers.delete(id) })
  const wait = () => { const due = [...timers.values()]; timers.clear(); for (const look of due) look() }
  return { video, wait, stop, timers }
}

test('跳转迟迟不完成、数据已经在：过一会儿原地再跳一次，同一个位置只补一次（#802）', () => {
  const { video, wait } = watched()
  assert.deepEqual(video.seeks, [])
  wait()
  assert.deepEqual(video.seeks, [.5])
  video.fire('seeking')
  wait()
  wait()
  assert.deepEqual(video.seeks, [.5])
  // Sent somewhere else later and stuck there too: that place gets its one more go.
  video.at = 2
  video.fire('seeking')
  wait()
  assert.deepEqual(video.seeks, [.5, 2])
})

test('装载已经停了、数据却没到位也算卡住', () => {
  const { video, wait } = watched({ readyState: 1, networkState: 1 })
  wait()
  assert.deepEqual(video.seeks, [.5])
})

test('跳完了、还在读、正在播放的都不动；读完仍卡着才补（#802）', () => {
  const finished = watched()
  finished.video.seeking = false
  finished.video.fire('seeked')
  assert.equal(finished.timers.size, 0)
  finished.wait()
  assert.deepEqual(finished.video.seeks, [])

  const loading = watched({ readyState: 1, networkState: 2 })
  loading.wait()
  assert.deepEqual(loading.video.seeks, [])
  loading.video.readyState = 4
  loading.wait()
  assert.deepEqual(loading.video.seeks, [.5])

  const playing = watched({ paused: false })
  playing.wait()
  assert.deepEqual(playing.video.seeks, [])

  // Given up loading: not looked at again.
  const broken = watched({ error: { code: 4 }, readyState: 0, networkState: 3 })
  broken.wait()
  assert.equal(broken.timers.size, 0)
  assert.deepEqual(broken.video.seeks, [])
})

test('拿掉之后不再看着', () => {
  const { video, wait, stop, timers } = watched()
  stop()
  assert.equal(timers.size, 0)
  video.fire('seeking')
  wait()
  assert.deepEqual(video.seeks, [])
})
