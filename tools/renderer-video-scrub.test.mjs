import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { landWherePressed } from '../renderer/video-scrub.js'

// A film with a keyframe every three seconds. A seek is on its way until `arrive`; until then the
// time reads as the place asked for, as in WebKit, and a rough one (fastSeek) lands on the keyframe
// before it.
class Video extends EventTarget {
  constructor() {
    super()
    Object.assign(this, { ownerDocument: new EventTarget(), duration: 12, paused: true, seeking: false, at: 0, landing: 0, seeks: [] })
  }
  get currentTime() { return this.at }
  set currentTime(time) { this.seek(time, time, 'exact') }
  fastSeek(time) { this.seek(time, Math.floor(time / 3) * 3, 'fast') }
  seek(time, landing, how) {
    Object.assign(this, { at: time, landing, seeking: true })
    this.seeks.push(`${how} ${time}`)
    this.dispatchEvent(new Event('seeking'))
  }
  arrive() {
    Object.assign(this, { at: this.landing, seeking: false })
    this.dispatchEvent(new Event('seeked'))
  }
}

// WebKit's own timeline (modern-media-controls/media/scrubbing-support.js): the press and every move
// jump roughly; the release jumps exactly only if the time is not yet the place asked for.
function timeline(video) {
  let asked, wasPaused
  const to = time => { asked = time; video.fastSeek(time) }
  return {
    press(time) {
      video.dispatchEvent(new Event('pointerdown'))
      wasPaused = video.paused
      video.paused = true
      to(time)
    },
    drag: to,
    release() {
      video.ownerDocument.dispatchEvent(new Event('pointerup'))
      if (asked && video.currentTime !== asked) video.currentTime = asked
      video.paused = wasPaused
    },
  }
}

const board = () => {
  const video = new Video()
  return { video, bar: timeline(video), stop: landWherePressed(video) }
}
const settle = video => { while (video.seeking) video.arrive() }

test('按下马上松开，快跳还没到：到了关键帧后补跳到点的地方（#757）', () => {
  const { video, bar } = board()
  bar.press(8)
  bar.release()
  assert.deepEqual(video.seeks, ['fast 8'], '内核自己漏了这一次精确跳')
  settle(video)
  assert.equal(video.currentTime, 8)
  assert.deepEqual(video.seeks, ['fast 8', 'exact 8'], '只补一次')
})

test('播着点进度条同样补跳，接着放（#757）', () => {
  const { video, bar } = board()
  video.paused = false
  bar.press(8)
  bar.release()
  settle(video)
  assert.deepEqual([video.currentTime, video.paused, video.seeks], [8, false, ['fast 8', 'exact 8']])
})

test('按住到快跳完了才松开：内核自己补了，页面不再跳（#757）', () => {
  const { video, bar } = board()
  bar.press(8)
  video.arrive()
  bar.release()
  settle(video)
  assert.deepEqual(video.seeks, ['fast 8', 'exact 8'])
})

test('按住拖动，途中跳到了也不插手；松手漏掉的那次才补（#757）', () => {
  const { video, bar } = board()
  bar.press(4)
  video.arrive()
  bar.drag(5)
  video.arrive()
  assert.deepEqual(video.seeks, ['fast 4', 'fast 5'], '拖着的时候页面没有跳')
  bar.drag(10)
  bar.release()
  settle(video)
  assert.deepEqual(video.seeks, ['fast 4', 'fast 5', 'fast 10', 'exact 10'])
})

test('连点两下同一处、两下不同处，都落在最后点的地方（#757）', () => {
  for (const second of [8, 2]) {
    const { video, bar } = board()
    bar.press(8)
    bar.release()
    bar.press(second)
    bar.release()
    settle(video)
    assert.equal(video.currentTime, second)
    assert.equal(video.seeks.filter(seek => seek.startsWith('exact')).length, 1, `第二下点 ${second}`)
  }
})

test('没按过视频：代码自己改时间、方向键跳，页面都不跟着跳（#757）', () => {
  const { video } = board()
  video.fastSeek(8)
  settle(video)
  video.currentTime = 2
  settle(video)
  assert.deepEqual(video.seeks, ['fast 8', 'exact 2'])
})

test('点完还没到，别处又改了时间：以后来的为准，不拉回去（#757）', () => {
  const { video, bar } = board()
  bar.press(8)
  bar.release()
  video.currentTime = 2
  settle(video)
  assert.deepEqual([video.currentTime, video.seeks], [2, ['fast 8', 'exact 2']])
})

test('跳着的时候按控件上别的钮：不把正在跳的当成这一下点的（#757）', () => {
  const { video } = board()
  video.fastSeek(8)
  video.dispatchEvent(new Event('pointerdown'))
  video.ownerDocument.dispatchEvent(new Event('pointerup'))
  settle(video)
  assert.deepEqual(video.seeks, ['fast 8'])
})

test('跳得准的内核（旧外壳）一次到位，页面不多跳（#757）', () => {
  const { video } = board()
  video.dispatchEvent(new Event('pointerdown'))
  video.currentTime = 8
  video.ownerDocument.dispatchEvent(new Event('pointerup'))
  settle(video)
  assert.deepEqual(video.seeks, ['exact 8'])
})

test('视频换掉或撤下后，页面不再动它（#757）', () => {
  const { video, bar, stop } = board()
  bar.press(8)
  bar.release()
  stop()
  settle(video)
  assert.deepEqual(video.seeks, ['fast 8'])
})
