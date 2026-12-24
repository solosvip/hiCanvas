import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { renderCowartFilmMp4 } from '../src/filmExport.js'
import { saidOfEncoder, videoEncoderReady } from '../src/filmEncoder.js'
import { describe } from '../src/app-language.js'

// A system that has no video encoder the first `none` times it is asked, and never one for sound: an export that
// gets past the picture stops there, before it needs a page.
function busySystem(t, none) {
  const asked = []
  globalThis.VideoEncoder = { isConfigSupported: async config => { asked.push(config.bitrate); return { supported: asked.length > none, config } } }
  globalThis.AudioEncoder = { isConfigSupported: async config => ({ supported: false, config }) }
  t.after(() => { delete globalThis.VideoEncoder; delete globalThis.AudioEncoder })
  return asked
}
const failure = work => work.then(() => null, error => error)
const export_ = more => renderCowartFilmMp4({ html: '', width: 640, height: 360, duration: 1, ...more })
const settings = { width: 640, height: 360, frameRate: 30, bitrate: 5_000_000 }

test('导出影片：系统头一回说没有视频编码器，过一会儿再问就有了，接着往下做（#851）', async t => {
  const asked = busySystem(t, 1), error = await failure(export_())
  assert.equal(error.wording.key, 'errors.filmAudioCodec', `停在了：${error.message}`)
  assert.equal(asked.length, 2)
  assert.notEqual(asked[0], asked[1], '同样的设置库会照旧答案回，得换一个问法')
})

test('一直没有：问满几次才说，说的是过一会儿再来；同一个窗口里再导出一次，是重新问系统的', async t => {
  const asked = busySystem(t, 6), rests = [1, 1]
  const busy = await failure(videoEncoderReady(settings, {}, rests))
  assert.deepEqual([busy.message, describe(busy, 'en')],
    ['系统这会儿腾不出编码器，过一会儿再导出一次。', 'The system has no encoder free right now. Try exporting again in a moment.'])
  assert.equal(asked.length, 3)
  assert.equal((await failure(videoEncoderReady(settings, {}, rests))).message, busy.message)
  assert.equal(asked.length, 6, '第二次导出又真的问了三次')
  assert.equal(new Set(asked).size, 6)
  assert.equal(await failure(videoEncoderReady(settings, {}, rests)), null)
})

test('等的时候点取消，当场停下', async t => {
  busySystem(t, 100)
  const stop = new AbortController(), waiting = failure(videoEncoderReady({ ...settings, width: 320 }, { signal: stop.signal }, [400]))
  setTimeout(() => stop.abort(), 20)
  assert.equal((await waiting).message, '已取消影片导出。')
})

test('开始编码那一刻才说没有：库的那段英文换成人话，原话留着；别的错照旧', async () => {
  const library = await readFile(new URL('../node_modules/mediabunny/dist/modules/src/media-source.js', import.meta.url), 'utf8')
  const sentences = library.replace(/`\s*\+ `/g, '').match(/is not supported in this environment/g)
  assert.equal(sentences?.length, 2, '画面和声音各一句，库换了说法这里要跟着改')
  const said = new Error('This specific encoder configuration (avc1.64001f, 5000000 bps) is not supported in this environment.')
  assert.deepEqual([saidOfEncoder(said).message, saidOfEncoder(said).cause], ['系统这会儿腾不出编码器，过一会儿再导出一次。', said])
  const other = new Error('别的')
  assert.equal(saidOfEncoder(other), other)
})
