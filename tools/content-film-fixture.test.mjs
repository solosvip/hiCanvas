import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { faultFilm } from './content-host/film-fixture.js'
import { filmAudioBudget, filmAudioStepBudget } from '../content-channel/film-export-protocol.js'

// When each stage of the stalled soundtrack is sent, as the page itself would schedule them.
function stagesSent(step) {
  const script = faultFilm('audio-hard', step).match(/<script>([\s\S]*)<\/script>/)[1], sent = []
  let connect, answer
  const port = { start() {}, postMessage: value => value.type === 'film-audio-stage' && sent.push({ stage: value.stage, at: answer }) }
  Object.defineProperty(port, 'onmessage', { set: handler => { connect = handler } })
  new Function('addEventListener', 'setTimeout', 'parent', script)(
    (type, listener) => listener({ data: { type: 'connect', options: {} }, source: 'parent', ports: [port], stopImmediatePropagation() {} }),
    (run, delay) => { answer = delay; run() }, 'parent')
  connect({ data: { type: 'request', command: 'film-audio', id: 'p1' } })
  return sent
}

// The check waits for the total limit; a step limit that runs out first would turn it red (#840).
for (const step of [1000, 3000]) test(`每步限时 ${step} 毫秒时，停住的音轨样本只有总时限会到期`, () => {
  const sent = stagesSent(step), total = filmAudioBudget(step)
  assert.equal(sent.length, 6)
  // The parent allows each wait a second over its limit (content-channel/parent.js).
  for (let i = 1; i < sent.length; i++) assert.ok(sent[i].at - sent[i - 1].at < filmAudioStepBudget(sent[i - 1].stage, step) + 1000, sent[i].stage)
  assert.ok(sent.at(-1).at + filmAudioStepBudget('mute', step) + 1000 > total)
  assert.ok(sent.at(-1).at < total)
})
