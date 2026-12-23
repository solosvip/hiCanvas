import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { gatePatience, gateWait } from './content-host/gate-wait.js'

// A busy machine without the waiting: its clock moves a second each time the step is asked after.
function busy(arrives = Infinity) {
  let at = 0
  return { now: () => at, ready: () => (at += 1000) >= arrives, pause: 0 }
}

test('内容自查：忙机器上很久才到的那一步照样算到了（#840）', async () => {
  const { ready, ...clock } = busy(31000)
  assert.equal(await gateWait('内容页载入', ready, clock), 31000, '旧时限 8 秒早就放弃了')
  assert.ok(gatePatience > 31000)
})

test('内容自查：一直没到的那一步照样红，并说清是哪一步、到了多少', async () => {
  const { ready, ...clock } = busy()
  await assert.rejects(gateWait('内容页回探测结果', ready, { ...clock, seen: () => '回了 2/3' }),
    /内容安全门禁等待超时：内容页回探测结果（等了 60 秒，回了 2\/3）/)
})
