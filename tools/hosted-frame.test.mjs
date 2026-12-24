import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHostedFrame } from '../renderer/hosted-frame.js'

const settled = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)) }
// Frames are given in order by `give`; each says whether it was let go of.
function hosted() {
  const asked = [], shown = [], frames = []
  const own = createHostedFrame({
    load: options => new Promise((resolve, reject) => asked.push({ ...options, reject, give() {
      const frame = { name: frames.length + 1, disposed: false, dispose() { this.disposed = true } }
      frames.push(frame)
      resolve(frame)
    } })),
    show: state => shown.push(state.frame?.name ?? state.error.message),
  })
  return { own, asked, shown, frames }
}

test('后台服务重启后没有这个网页了：自己重新载入，新的来了旧的才放手（#854）', async () => {
  const { own, asked, shown, frames } = hosted()
  asked[0].give(); await settled()
  asked[0].onInvalidated(); await settled()
  assert.deepEqual([asked.length, shown, frames[0].disposed], [2, [1], false], '等新的时旧的还在')
  asked[1].onWaiting(new Error('away'))
  assert.deepEqual(shown, [1], '画面还在，不换成一句话')
  asked[1].give(); await settled()
  assert.deepEqual([shown, frames.map(frame => frame.disposed)], [[1, 2], [true, false]])
  own.dispose()
  assert.equal(frames[1].disposed, true)
})

test('正在操作或编辑里面时先不动它，停下来才重新载入；没再载成就留着旧的', async () => {
  const { own, asked, shown, frames } = hosted()
  own.setBusy(true)
  asked[0].give(); await settled()
  asked[0].onInvalidated(); await settled()
  assert.equal(asked.length, 1)
  own.setBusy(false); await settled()
  assert.equal(asked.length, 2)
  asked[1].reject(new Error('gone')); await settled()
  assert.deepEqual([shown, frames[0].disposed], [[1], false])
  own.setBusy(true); own.setBusy(false); await settled()
  assert.equal(asked.length, 2, '没有新的理由就不反复载')
  own.dispose()
})

test('还没出来时说明为什么等、为什么不行；删掉以后才到的放手，不再上画板', async () => {
  const { own, asked, shown, frames } = hosted()
  asked[0].onWaiting(new Error('full'))
  assert.deepEqual(shown, ['full'])
  own.dispose()
  assert.equal(asked[0].signal.aborted, true)
  asked[0].give(); await settled()
  assert.deepEqual([shown, frames[0].disposed], [['full'], true])
  const failed = hosted()
  failed.asked[0].reject(new Error('broken')); await settled()
  assert.deepEqual(failed.shown, ['broken'])
})
