import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boardAtRest } from './renderer-preview/camera-layout-guard.mjs'

// A board laid out at the moments given, watched on a clock that only waiting moves.
function board(laidOutAt) {
  let time = 0
  const waits = []
  return {
    waits,
    layouts: async () => laidOutAt.filter(at => at <= time).length,
    options: { wait: async ms => { waits.push(ms); time += ms }, now: () => time }
  }
}

test('画板本来就静着：等 300 毫秒就往下走', async () => {
  const still = board([])
  await boardAtRest(still.layouts, still.options)
  assert.deepEqual(still.waits, [300])
})

test('机器忙，前面的动作晚了一点才收尾：等到整整一秒没有排版', async () => {
  const late = board([120, 700])
  await boardAtRest(late.layouts, late.options)
  assert.deepEqual(late.waits, [300, 1000, 1000])
})

test('静着还一直排版的画板照样报红，隔大半秒才排一次的也一样', async () => {
  for (const every of [16, 900]) {
    const restless = board(Array.from({ length: 20000 / every }, (_, i) => (i + 1) * every))
    restless.options.limit = 5000
    if (every === 900) await restless.options.wait(700)
    await assert.rejects(boardAtRest(restless.layouts, restless.options), /画板静止时仍在排版/)
  }
})
