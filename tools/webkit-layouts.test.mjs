import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { countLayouts, layoutTimeline } from './webkit-layouts.mjs'

test('数排版：时间线的记录一层套一层，只数 Layout，时长按秒加起来', () => {
  const frame = { type: 'RenderingFrame', startTime: 1, endTime: 1.02, children: [
    { type: 'RecalculateStyles', startTime: 1, endTime: 1.001 },
    { type: 'Layout', startTime: 1.001, endTime: 1.003 },
    { type: 'FunctionCall', startTime: 1.003, endTime: 1.01, children: [{ type: 'Layout', startTime: 1.004, endTime: 1.005 }] },
    { type: 'Layout', startTime: 1.01 },
  ] }
  const counted = countLayouts(frame)
  assert.equal(counted.count, 3)
  assert.ok(Math.abs(counted.seconds - 0.003) < 1e-9)
  assert.deepEqual(countLayouts({ type: 'Paint', startTime: 0, endTime: 1 }), { count: 0, seconds: 0 })
})

test('数排版：开始以后才数，读数照 Chromium 的 Performance.getMetrics 的样子给', async () => {
  const session = new EventEmitter(), sent = []
  session.send = async method => { sent.push(method) }
  const page = { evaluate: async () => {} }
  const timeline = layoutTimeline(session, page)
  await assert.rejects(timeline.metrics(), /Performance\.enable/)
  session.emit('Timeline.eventRecorded', { record: { type: 'Layout', startTime: 0, endTime: 1 } })
  await timeline.start()
  assert.deepEqual(sent, ['Timeline.enable', 'Timeline.setInstruments', 'Timeline.start'])
  const layout = { type: 'Layout', startTime: 2, endTime: 2.5 }
  session.emit('Timeline.eventRecorded', { record: { type: 'RenderingFrame', startTime: 2, endTime: 3, children: [layout] } })
  const { metrics } = await timeline.metrics()
  assert.deepEqual(metrics, [{ name: 'LayoutCount', value: 1 }, { name: 'LayoutDuration', value: 0.5 }])
  await timeline.stop()
  assert.equal(sent.at(-1), 'Timeline.stop')
  session.emit('Timeline.eventRecorded', { record: { type: 'Layout', startTime: 4, endTime: 5 } })
  await timeline.start()
  assert.equal((await timeline.metrics()).metrics[0].value, 1, '停了以后的不数')
})

test('数排版：上一段的记录晚到，不算到下一段头上；一直在排的页面最多等到上限（#871）', async () => {
  const session = Object.assign(new EventEmitter(), { send: async () => {} }), layout = { type: 'Layout', startTime: 1, endTime: 2 }
  const timeline = layoutTimeline(session, { evaluate: async () => {} })
  await timeline.start()
  const count = async options => (await timeline.metrics(options)).metrics[0].value
  setTimeout(() => session.emit('Timeline.eventRecorded', { record: layout }), 20)
  setTimeout(() => session.emit('Timeline.eventRecorded', { record: layout }), 75)
  const before = await count()
  assert.equal(before, 2)
  assert.equal(await count() - before, 0)
  const laying = setInterval(() => session.emit('Timeline.eventRecorded', { record: layout }), 10), begun = Date.now()
  try { assert.ok(await count({ most: 200 }) > 2) } finally { clearInterval(laying) }
  assert.ok(Date.now() - begun < 1000)
})
