import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runQueue } from './work-queue.mjs'

test('几路同时跑：哪一路先空下来就接着跑下一项，不按事先分好的路干等；路数多过检查就按检查数 (#368)', async () => {
  const lanes = [], running = new Set(), tick = () => new Promise(resolve => setImmediate(resolve))
  let most = 0
  await runQueue([['长', 6], ['中', 3], ['短一', 1], ['短二', 1], ['短三', 1]], 2, async ([name, steps], lane) => {
    running.add(name); most = Math.max(most, running.size); lanes.push([name, lane])
    for (let i = 0; i < steps; i++) await tick()
    running.delete(name)
  })
  assert.equal(most, 2)
  // 「长」占着第 0 路的时候，第 1 路跑完「中」接着把三个短的都跑了。
  assert.deepEqual(lanes, [['长', 0], ['中', 1], ['短一', 1], ['短二', 1], ['短三', 1]])
  const seen = []
  await runQueue(['a', 'b'], 8, async (item, lane) => { seen.push([item, lane]) })
  assert.deepEqual(seen, [['a', 0], ['b', 1]])
})

test('要一项给一项的来源也行，有几路就开几路；来源断了，别的几路手上的先做完，再说出来 (#918)', async () => {
  const taken = []
  async function* handed() { yield 'a'; yield 'b'; yield 'c' }
  await runQueue(handed(), 2, async (item, lane) => { taken.push([item, lane]) })
  assert.deepEqual(taken.map(([item]) => item), ['a', 'b', 'c'])
  assert.deepEqual(new Set(taken.map(([, lane]) => lane)), new Set([0, 1]))
  const done = [], tick = () => new Promise(resolve => setImmediate(resolve))
  async function* breaking() { yield 'a'; throw new Error('领不到了') }
  await assert.rejects(runQueue(breaking(), 3, async item => { await tick(); await tick(); done.push(item) }), /领不到了/)
  assert.deepEqual(done, ['a'])
})
