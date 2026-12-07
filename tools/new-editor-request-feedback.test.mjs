import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { followRequests, requestNotice, REQUEST_READ_EVERY } from '../src/new-editor/request-feedback.js'
import { sayNotice } from './app-notices.mjs'

const request = (id, status, delivery, message) => ({ id, status, ...(delivery && { delivery: { status: delivery } }), ...(message && { message }) })

test('每种状态的提示和旧版一字不差；等 Agent 和失败的一直留着，失败的标成错误', () => {
  const notice = (value, language) => { const { id, ...rest } = sayNotice(requestNotice(value), language); return rest }
  assert.deepEqual(notice(request('a', 'pending', 'waiting')), {
    title: '等待 Agent 连接', description: '请求已保存在本对话。从 REX 中让 Agent 重新连接这个画板，即可继续处理。', severity: 'info', keepOpen: true,
  })
  assert.deepEqual(notice(request('a', 'pending', 'delivered')), {
    title: '画板请求已发送', description: '可继续编辑画板，结果会回到本对话。', severity: 'info', keepOpen: false,
  })
  assert.deepEqual(notice(request('a', 'working', 'delivered')), {
    title: 'Agent 正在制作', description: '可继续编辑画板，结果会回到本对话。', severity: 'info', keepOpen: false,
  })
  assert.deepEqual(notice(request('a', 'completed')), { title: '画板任务已完成', description: '结果已返回画板。', severity: 'info', keepOpen: false })
  assert.deepEqual(notice(request('a', 'completed', null, '做好了三张图。')).description, '做好了三张图。')
  assert.deepEqual(notice(request('a', 'failed', null, '合成失败原因。')), {
    title: '画板任务未完成', description: '合成失败原因。', severity: 'error', keepOpen: true,
  })
  assert.equal(requestNotice(request('x1', 'working')).id, 'request-x1')
})

test('界面语言是英文时，每种状态的提示是英文；Agent 和本机服务说的原因照它们说的（#540）', () => {
  const notice = value => { const { title, description } = sayNotice(requestNotice(value), 'en'); return [title, description] }
  assert.deepEqual(notice(request('a', 'pending', 'waiting')), [
    'Waiting for the Agent to connect', 'The request is saved in this conversation. Have the Agent reconnect to this board from REX to carry on.',
  ])
  assert.deepEqual(notice(request('a', 'pending', 'delivered')), [
    'Board request sent', 'You can keep editing the board; the result will come back to this conversation.',
  ])
  assert.deepEqual(notice(request('a', 'working', 'delivered'))[0], 'The Agent is working on it')
  assert.deepEqual(notice(request('a', 'completed')), ['Board task finished', 'The result is back on the board.'])
  assert.deepEqual(notice(request('a', 'failed', null, 'Rendering failed.')), ['Board task not finished', 'Rendering failed.'])
})

const settle = () => new Promise(resolve => setImmediate(resolve))
// Reads answered from `replies` in turn (the first as it starts); the timer is run by hand.
function setup(replies) {
  const shown = [], timers = []
  let reads = 0
  const read = async () => {
    const reply = replies[Math.min(reads++, replies.length - 1)]
    if (reply instanceof Error) throw reply
    return reply
  }
  const stop = followRequests({
    read, toasts: { show: notice => shown.push([notice.id, sayNotice(notice).title]) },
    setTimer: (fn, ms) => { timers.push([fn, ms]); return timers.length }, clearTimer: id => { timers[id - 1] = null },
  })
  const tick = async () => { await timers[0]?.[0](); await settle() }
  return { shown, timers, stop, tick, reads: () => reads }
}

test('打开时已经结束的不提；每个请求每换一个状态提一次，同一状态不重复', async () => {
  const f = setup([
    [request('old', 'completed'), request('a', 'pending', 'waiting')],
    [request('old', 'completed'), request('a', 'pending', 'waiting')],
    [request('old', 'completed'), request('a', 'working', 'waiting'), request('b', 'pending', 'waiting')],
    [request('old', 'completed'), request('a', 'completed', 'waiting'), request('b', 'failed', 'waiting', '合成失败原因。')],
  ])
  await settle()
  assert.equal(f.timers[0][1], REQUEST_READ_EVERY)
  assert.deepEqual(f.shown, [['request-a', '等待 Agent 连接']])
  await f.tick()
  assert.equal(f.shown.length, 1, '同一状态不重复')
  await f.tick()
  await f.tick()
  assert.deepEqual(f.shown.slice(1), [
    ['request-a', 'Agent 正在制作'], ['request-b', '等待 Agent 连接'], ['request-a', '画板任务已完成'], ['request-b', '画板任务未完成'],
  ])
  f.stop()
})

test('上一次还没读回来，到点也不再读，读回来的按先后', async () => {
  const reads = []
  const timers = []
  const shown = []
  const stop = followRequests({
    read: () => new Promise(resolve => { reads.push(resolve) }), toasts: { show: notice => shown.push(sayNotice(notice).title) },
    setTimer: fn => { timers.push(fn); return 1 }, clearTimer: () => {},
  })
  await timers[0]()
  await timers[0]()
  assert.equal(reads.length, 1)
  reads[0]([request('a', 'pending', 'waiting')])
  await settle()
  void timers[0]()
  assert.equal(reads.length, 2)
  reads[1]([request('a', 'working', 'waiting')])
  await settle()
  assert.deepEqual(shown, ['等待 Agent 连接', 'Agent 正在制作'])
  stop()
})

test('读不到时什么都不说，下次照常；只看最近 20 个；停下以后不再提', async () => {
  const many = Array.from({ length: 25 }, (_, i) => request(`r${i}`, 'pending', 'waiting'))
  const f = setup([new Error('本机服务没有回应'), many, many])
  await settle()
  assert.equal(f.shown.length, 0)
  await f.tick()
  assert.deepEqual(f.shown.map(([id]) => id), many.slice(-20).map(({ id }) => `request-${id}`))
  f.stop()
  assert.equal(f.timers[0], null)
  const late = setup([[request('a', 'pending', 'waiting')]])
  late.stop()
  await settle()
  assert.equal(late.shown.length, 0, '停下前发出的读取回来也不提')
})
