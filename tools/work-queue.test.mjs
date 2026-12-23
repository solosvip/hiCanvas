import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runQueue } from './work-queue.mjs'

test('几路同时跑：哪一路先空下来就接着跑下一项，不按事先分好的路干等；路数多过检查就按检查数 (#368)', async () => {
  const lanes = [], running = new Set(), tick = () => new Promise(resolve => setImmediate(resolve))
  let most = 0
  await runQueue([['长', 6], ['中', 3], ['短一', 1], ['短二', 1], ['短三', 1]], 2, () => false, async ([name, steps], lane) => {
    running.add(name); most = Math.max(most, running.size); lanes.push([name, lane])
    for (let i = 0; i < steps; i++) await tick()
    running.delete(name)
  })
  assert.equal(most, 2)
  // 「长」占着第 0 路的时候，第 1 路跑完「中」接着把三个短的都跑了。
  assert.deepEqual(lanes, [['长', 0], ['中', 1], ['短一', 1], ['短二', 1], ['短三', 1]])
  const seen = []
  await runQueue(['a', 'b'], 8, () => false, async (item, lane) => { seen.push([item, lane]) })
  assert.deepEqual(seen, [['a', 0], ['b', 1]])
})

test('看时机的检查跑的时候，这台机器上别的都不跑：它们先一项项跑完，其余的再几路同时跑 (#883)', async () => {
  const running = new Set(), beside = {}, tick = () => new Promise(resolve => setImmediate(resolve))
  await runQueue(['甲', '看时机一', '乙', '看时机二'], 3, name => name.startsWith('看时机'), async name => {
    running.add(name); beside[name] = [...running].filter(other => other !== name)
    for (let i = 0; i < 3; i++) await tick()
    running.delete(name)
  })
  assert.deepEqual(beside, { 看时机一: [], 看时机二: [], 甲: [], 乙: ['甲'] })
})
