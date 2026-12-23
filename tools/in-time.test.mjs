import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { inTime } from './renderer-preview/in-time.mjs'

// Steps that take the given times on a clock of their own, each reading its own number.
const machine = (...times) => {
  let clock = 0, runs = 0
  return { now: () => clock, steps: async () => { clock += times[runs]; return ++runs }, runs: () => runs }
}

test('有时限的读数：赶上了的只读一次，对不对都照用；超时的那次不算，重走一遍 (#714)', async () => {
  const quick = machine(319)
  assert.equal(await inTime(quick.steps, 320, quick), 1)
  assert.equal(quick.runs(), 1)
  const busy = machine(320, 900, 40)
  assert.equal(await inTime(busy.steps, 320, busy), 3)
})

test('有时限的读数：一直赶不上就明说机器太慢，不拿超时的读数去比 (#714)', async () => {
  const slow = machine(500, 500, 512)
  await assert.rejects(inTime(slow.steps, 320, { ...slow, times: 3 }), /机器太慢：3 次都没能在 320 毫秒里走完这几步（最后一次 512 毫秒）/)
  assert.equal(slow.runs(), 3)
})

test('有时限的读数：每次重走前后要做的事都做，用掉的时间不算进时限 (#797)', async () => {
  const busy = machine(400, 40), done = []
  let clock = 0
  const now = () => busy.now() + clock
  const around = { before: async () => { clock += 5000; done.push('摆好') }, after: async () => { clock += 5000; done.push('收好') } }
  assert.equal(await inTime(busy.steps, 320, { now, ...around }), 2)
  assert.deepEqual(done, ['摆好', '收好', '摆好', '收好'])
})
