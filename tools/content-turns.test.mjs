import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createContentTurns } from '../renderer/content-turns.js'

const settled = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)) }
const passing = again => Object.assign(new Error(again), { again })

test('一次最多载入三个，前面的好了后面的接上，按先后来（#854）', async () => {
  const turns = createContentTurns(), going = [], started = []
  const all = Array.from({ length: 8 }, (_, index) => turns.take(() => {
    started.push(index)
    return new Promise(resolve => going.push(() => resolve(index)))
  }))
  await settled()
  assert.deepEqual(started, [0, 1, 2])
  going.shift()()
  await settled()
  assert.deepEqual(started, [0, 1, 2, 3])
  while (going.length) { going.shift()(); await settled() }
  assert.deepEqual(await Promise.all(all), [0, 1, 2, 3, 4, 5, 6, 7])
})

test('还没轮到就删掉或切走的，从头到尾不去要；轮到的位置让给后面的', async () => {
  const turns = createContentTurns({ atOnce: 1 }), left = new AbortController(), started = []
  let release
  const first = turns.take(() => new Promise(resolve => { release = resolve }))
  const gone = turns.take(() => { started.push('gone') }, { signal: left.signal })
  const next = turns.take(() => { started.push('next') })
  await settled()
  left.abort()
  await assert.rejects(gone, { name: 'AbortError' })
  release()
  await Promise.all([first, next])
  assert.deepEqual(started, ['next'])
  await assert.rejects(turns.take(() => { started.push('late') }, { signal: left.signal }), { name: 'AbortError' })
  assert.deepEqual(started, ['next'])
})

test('服务忙、连不上、放不下：等一会儿自己再试，只有忙不说；等的时候不占着位置；别的错马上说（#854）', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const turns = createContentTurns({ atOnce: 1 }), said = [], failures = ['busy', 'away', 'full'].map(passing)
  let tries = 0
  const page = turns.take(() => { tries++; if (failures.length) throw failures.shift(); return 'page' }, { onWaiting: error => said.push(error.message) })
  await settled()
  assert.equal(await turns.take(() => 'other'), 'other', '等的时候别的照样载入')
  for (const [pause, most] of [[1000, 2], [2000, 3], [30000, 4]]) {
    t.mock.timers.tick(pause)
    await settled()
    assert.equal(tries, most)
  }
  assert.deepEqual([await page, said], ['page', ['away', 'full']])
  await assert.rejects(turns.take(() => { throw new Error('broken') }), /broken/)
  const left = new AbortController(), waiting = turns.take(() => { throw passing('full') }, { signal: left.signal })
  await settled()
  left.abort()
  await assert.rejects(waiting, { name: 'AbortError' })
})

test('放不下的，这一页放手了别的网页就马上再试，不用等满时间', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const turns = createContentTurns()
  let room = false
  const page = turns.take(() => { if (!room) throw passing('full'); return 'page' })
  await settled()
  room = true
  turns.freed()
  assert.equal(await page, 'page')
})
