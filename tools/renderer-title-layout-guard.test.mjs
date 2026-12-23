import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTitleLayoutRoots, titleLayouts } from './renderer-preview/title-layout-guard.mjs'

const box = { left: 100, top: 40, right: 260, bottom: 68 }
const quad = (left, top, right, bottom) => [left, top, right, top, right, bottom, left, bottom]
const layout = root => ({ type: 'Layout', data: { root } })

test('标题框以内的排版放行；整页排版和超出标题框的排版必须拦下', () => {
  assert.equal(checkTitleLayoutRoots([{ type: 'Paint' }, layout(quad(100, 40, 260, 68)), layout(quad(110, 44, 200, 60))], box), 2)
  assert.throws(() => checkTitleLayoutRoots([layout(quad(0, 0, 1280, 800))], box), /布局传播到标题以外/)
  assert.throws(() => checkTitleLayoutRoots([layout(quad(100, 40, 260, 68)), layout(quad(100, 40, 260, 90))], box), /布局传播到标题以外/)
})

test('没有排版记录、或记录说不出从哪里排起时，拒绝宣称隔离成功', () => {
  for (const records of [[], [{ type: 'Paint' }], [{ type: 'Layout' }], [{ type: 'Layout', data: {} }], [layout([0, 0, 1, 1])]]) {
    assert.throws(() => checkTitleLayoutRoots(records, box), /缺少标题布局证据|无法定位实际布局根/)
  }
})

const page = [1280, 800]
const own = layout(quad(100, 40, 260, 68)), whole = layout(quad(0, 0, 1280, 800))
const script = { type: 'FireAnimationFrame', data: { scriptName: 'http://127.0.0.1/x/toast.js?v=1' } }
// Measurements in turn; `times` says how often one was taken and the page waited for.
const turns = (...list) => {
  const times = { measured: 0, settled: 0 }
  return { times, measure: async () => list[Math.min(times.measured++, list.length - 1)], settle: async () => { times.settled++ } }
}

test('量某个标题时页面别处碰巧整页排了一次：再量这一个，量到只排标题自己就放行（#798）', async () => {
  const { times, measure, settle } = turns([whole, script], [own, own])
  assert.equal(await titleLayouts(measure, box, page, { settle }), 2)
  assert.deepEqual(times, { measured: 2, settled: 1 })
})

test('连着三次都整页排版才报红，报红时写明页面在做什么（#798）', async () => {
  const { times, measure, settle } = turns([whole, script, script])
  await assert.rejects(titleLayouts(measure, box, page, { settle }),
    /布局传播到标题以外.*连量 3 次都整页排版，最后一次页面在做：Layout×1、FireAnimationFrame（toast\.js）×2/)
  assert.deepEqual(times, { measured: 3, settled: 2 })
})

test('超出标题框、但不是整页的排版，第一次就报红（#798）', async () => {
  const { times, measure, settle } = turns([layout(quad(100, 40, 260, 90))])
  await assert.rejects(titleLayouts(measure, box, page, { settle }), /布局传播到标题以外/)
  assert.deepEqual(times, { measured: 1, settled: 0 })
})
