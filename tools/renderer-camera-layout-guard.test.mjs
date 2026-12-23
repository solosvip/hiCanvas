import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boardAtRest, cheapPass } from './renderer-preview/camera-layout-guard.mjs'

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

// Rounds of measuring that give the times listed, one after the other.
function rounds(...times) {
  let done = 0
  const go = async () => {
    const [passMs, boardLayoutMs] = times[Math.min(done, times.length - 1)]
    done += 1
    return { passMs, boardLayoutMs }
  }
  return { go, get done() { return done } }
}

test('平移缩放不重排画板：一轮就够', async () => {
  const cheap = rounds([20.3, 123.3])
  assert.deepEqual(await cheapPass(cheap.go), { passMs: 20.3, boardLayoutMs: 123.3 })
  assert.equal(cheap.done, 1)
})

test('机器忙了一下，一轮量得不准：再量一轮，不误报（#824）', async () => {
  const uneven = rounds([25.9, 66.7], [23.6, 152.6])
  assert.equal((await cheapPass(uneven.go)).passMs, 23.6)
  assert.equal(uneven.done, 2)
})

test('真的重排了画板：量几轮都一样，照样报红，三轮的数都说出来', async () => {
  const dear = rounds([70, 80], [120, 125], [66, 90])
  await assert.rejects(cheapPass(dear.go), /重排了，量了 3 轮都是：单次 70\.0 毫秒.*单次 120\.0 毫秒.*单次 66\.0 毫秒/)
  // Laying the board out took no time at all: nothing was measured, which passes nothing.
  await assert.rejects(cheapPass(rounds([0, 0]).go), /重排了/)
})
