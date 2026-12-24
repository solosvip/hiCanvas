import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { contentText } from '../content-channel/text.js'
import { contentTextEn } from '../content-channel/text-en.js'
import { noEncoder, overWithoutEncoder } from './content-host/encoder-retry.mjs'

// What a busy Mac answered in the run that went red (#840).
const refused = 'page.evaluate: Error: This specific encoder configuration (avc1.64000d, 500000 bps, 48x32, hardware '
  + 'acceleration: no-preference) is not supported in this environment. Consider using another codec.'

const answers = (...list) => {
  let asked = 0
  return { asked: () => asked, run: async () => { const answer = list[asked++]; if (answer instanceof Error) throw answer; return answer } }
}
const quick = said => ({ pause: 0, say: line => said.push(line) })

test('影片导出检查：一时没有编码器就再来一遍，过了算过（#840）', async () => {
  const said = [], export_ = answers(new Error(refused), 'mp4')
  assert.equal(await overWithoutEncoder(export_.run, quick(said)), 'mp4')
  assert.equal(export_.asked(), 2)
  assert.match(said.join(), /第 2 遍，共 3 遍/, '再来过要说出来')
})

test('影片导出检查：一直没有编码器照样红，别的错一次就红', async () => {
  const never = answers(new Error(refused), new Error(refused), new Error(refused), 'mp4')
  await assert.rejects(overWithoutEncoder(never.run, quick([])), /is not supported in this environment/)
  assert.equal(never.asked(), 3)
  const broken = answers(new Error('page.evaluate: Error: 画面是 H.264，声音是 AAC'), 'mp4')
  await assert.rejects(overWithoutEncoder(broken.run, quick([])), /声音是 AAC/)
  assert.equal(broken.asked(), 1)
})

test('影片导出检查：应用自己说没有编码器的那几句话也认得', async () => {
  for (const file of ['../src/text.js', '../src/text-en.js']) {
    const words = await readFile(new URL(file, import.meta.url), 'utf8')
    for (const key of ['filmVideoCodec', 'filmAudioCodec', 'filmEncoderBusy']) {
      const said = words.match(new RegExp(`${key}: '([^']*)'`))?.[1]
      assert.ok(said && noEncoder(new Error(said)), `${file} ${key}：${said}`)
    }
  }
})

test('影片导出检查：把影片读回来核对时解码器倒下，也再来一遍（#931）', async () => {
  // What the check said in the run that went red.
  const said = [], export_ = answers(new Error('legacy Decoder failure {"completed":["render"]}'), 'mp4')
  assert.equal(await overWithoutEncoder(export_.run, quick(said)), 'mp4')
  assert.equal(export_.asked(), 2)
  for (const words of [contentText, contentTextEn]) {
    assert.ok(noEncoder(new Error(words.film.videoDecoderLost)), words.film.videoDecoderLost)
    assert.ok(!noEncoder(new Error(words.film.videoUndecodable)), words.film.videoUndecodable)
  }
})
