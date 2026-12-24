import './test-sandbox.mjs'
// The pictures an export takes out of a film's own videos (#931): the library finds the frame by itself, only the
// system's decoders are stand-ins.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CustomVideoDecoder, VideoSample, registerDecoder } from 'mediabunny'
import { createFilmVideoFrames, decodeFrame } from '../content-channel/film-video-frames.js'
import { describeContent } from '../content-channel/words.js'
import { base64 } from './renderer-preview/video-data-grid-mp4.js'

// What becomes of the decoders, in the order the system gives them: an error is one that falls over.
const given = []
let fates = []
registerDecoder(class extends CustomVideoDecoder {
  static supports() { return true }
  init() {
    given.push(this)
    this.fate = fates.shift()
  }
  decode({ timestamp, duration }) {
    if (this.fate) this.onError(this.fate)
    else this.onSample(new VideoSample(new Uint8Array(4), { format: 'RGBA', codedWidth: 1, codedHeight: 1, timestamp, duration }))
  }
  flush() {}
  close() {}
})
const lost = (name = 'EncodingError') => new DOMException('Decoder failure', name)
const failure = work => work.then(() => null, error => error)

// A page of a film with one video, half a second into it, and the times of the frames drawn from it.
function filmPage(t) {
  const drawn = []
  globalThis.VideoFrame = class {
    constructor(_data, { timestamp }) { this.timestamp = timestamp }
    close() {}
  }
  globalThis.CanvasRenderingContext2D = class {
    save() {}
    restore() {}
    translate() {}
    rotate() {}
    scale() {}
    drawImage(frame) { drawn.push(frame.timestamp) }
  }
  globalThis.document = { createElement: () => ({ getContext: () => new CanvasRenderingContext2D() }) }
  t.after(() => { for (const name of ['VideoFrame', 'CanvasRenderingContext2D', 'document']) delete globalThis[name] })
  const video = { src: `data:video/mp4;base64,${base64}`, currentTime: 0.5, clientWidth: 160, clientHeight: 90 }
  const padding = { paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' }
  const style = { display: 'block', visibility: 'visible', objectFit: 'contain', ...padding }
  return { video, drawn, doc: { querySelectorAll: () => [video], defaultView: { getComputedStyle: () => style } } }
}

test('导出影片：系统的解码器倒下了，同一帧换一个新的再取，画出来的还是那一帧（#931）', async t => {
  const { doc, video, drawn } = filmPage(t), frames = createFilmVideoFrames()
  t.after(() => frames.dispose())
  for (const falls of [[], [lost()], [lost(), lost('NotSupportedError')]]) {
    given.length = 0
    fates = [...falls]
    assert.ok((await frames.render(doc)).get(video))
    assert.equal(given.length, falls.length + 1, '每次都是向系统新要的一个')
  }
  assert.equal(drawn.length, 3)
  assert.equal(new Set(drawn).size, 1, `三次画的是同一帧：${drawn}`)
  assert.ok(drawn[0] > 0, '不是开头那一帧')
})

// Answers one after another to the same frame asked for again.
function sinkOf(...answers) {
  const sink = { asked: 0 }
  sink.getSample = async () => {
    const answer = answers[sink.asked++]
    if (answer instanceof Error) throw answer
    return answer
  }
  return sink
}
const wanted = () => false, cancelled = () => true

test('三个都倒下才停，说清是影片里的视频这会儿解不出来；别的错一次就停，不多等', async () => {
  const never = sinkOf(lost(), lost(), lost(), 'frame'), said = await failure(decodeFrame(never, 0, wanted, [1, 1]))
  assert.equal(never.asked, 3)
  assert.deepEqual([said.message, describeContent(said, 'en')], ['影片中的视频这会儿解不出来，过一会儿再导出一次。一直这样的话，换一个视频文件。',
    'A video in the film can’t be decoded right now. Try exporting again in a moment. If it keeps happening, use another video file.'])
  const broken = sinkOf(new Error('别的错'), 'frame')
  assert.equal((await failure(decodeFrame(broken, 0, wanted, [1, 1]))).message, '别的错')
  assert.equal(broken.asked, 1)
})

test('取画面的时候点了取消：取到的画面放掉，不再要新的解码器', async () => {
  let closed = 0
  const late = await failure(decodeFrame(sinkOf({ close: () => { closed++ } }), 0, cancelled))
  assert.deepEqual([late.name, closed], ['AbortError', 1])
  const fallen = sinkOf(lost(), 'frame')
  assert.equal((await failure(decodeFrame(fallen, 0, cancelled))).name, 'AbortError')
  assert.equal(fallen.asked, 1)
})
