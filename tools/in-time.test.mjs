import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { inTime } from './renderer-preview/in-time.mjs'
import { zoomRests } from './renderer-preview/details-smoke.mjs'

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

test('有时限的读数：页面自己记着每一步什么时候到的，就按它记的算，问和答用掉的时间不算 (#883)', async () => {
  const busy = machine(900, 900, 900), told = [330, 319]
  const steps = async () => ({ which: await busy.steps(), heard: told.shift() })
  assert.deepEqual(await inTime(steps, 320, { ...busy, took: read => read.heard }), { which: 2, heard: 319 })
})

test('有时限的读数：每次重走前后要做的事都做，用掉的时间不算进时限 (#797)', async () => {
  const busy = machine(400, 40), done = []
  let clock = 0
  const now = () => busy.now() + clock
  const around = { before: async () => { clock += 5000; done.push('摆好') }, after: async () => { clock += 5000; done.push('收好') } }
  assert.equal(await inTime(busy.steps, 320, { now, ...around }), 2)
  assert.deepEqual(done, ['摆好', '收好', '摆好', '收好'])
})

test('缩放停下才改描边：按页面记下的时刻判，机器卡住的那一下算停过，缩放半路就改的看得出来 (#883)', () => {
  const zooms = [0, 50, 100, 150, 200]
  assert.deepEqual(zoomRests({ zooms, changes: [325] }, 120), { run: 200, waited: 125, last: 125 })
  // Changed 10 ms after the zoom before it, while the zoom still went on.
  assert.deepEqual(zoomRests({ zooms, changes: [110, 325] }, 120), { run: 200, waited: 10, last: 125 })
  // The machine stood still for 130 ms: the zoom rested there, and a change then is right.
  assert.deepEqual(zoomRests({ zooms: [0, 50, 180, 230], changes: [172, 352] }, 120), { run: 50, waited: 122, last: 122 })
})
