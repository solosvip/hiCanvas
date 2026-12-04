import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { atom } from '@tldraw/state'
import { guardSaves } from '../src/new-editor/save-guard.js'

// #397: what is not saved yet in the new editor shows as the old app's notice, is tried again,
// and holds back leaving. The smallest DOM the notice needs; its look is checked in a window.
class Element extends EventTarget {
  children = []
  attributes = {}
  parent = null
  constructor(document) { super(); this.ownerDocument = document }
  setAttribute(name, value) { this.attributes[name] = value }
  get isConnected() { return this.parent !== null }
  append(...children) { children.forEach(child => { child.parent = this; this.children.push(child) }) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null }
}
const settle = () => new Promise(resolve => setImmediate(resolve))
const unanswered = { reason: 'unsaved', records: 1, error: { message: '本机服务没有答复。', code: 'unreachable' } }

// A session whose retry fails until `saves` is set, as the runtime's does: submitting, then the
// same work kept (a new pending state) or saved.
function harness(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const document = { defaultView: new EventTarget(), createElement() { return new Element(this) } }
  const host = new Element(document)
  const state = atom('session', { pending: null, isSubmitting: false, isGestureActive: false })
  const set = patch => state.set({ ...state.get(), ...patch })
  const calls = { retry: 0, idle: 0, side: 0 }, service = { saves: false }
  const session = {
    state,
    whenIdle: async () => { calls.idle++ },
    async retry() {
      calls.retry++
      set({ isSubmitting: true })
      await null
      if (service.saves) return set({ isSubmitting: false, pending: null })
      set({ isSubmitting: false, pending: { ...state.get().pending } })
      throw new Error('还是没有答复')
    },
  }
  const guard = guardSaves({ host, session, onRetry: () => { calls.side++ } })
  t.after(() => guard.dispose())
  const notice = () => host.children[0]?.children[0].textContent ?? null
  const tick = async ms => { t.mock.timers.tick(ms); await settle() }
  return { document, host, set, calls, service, guard, notice, tick }
}

test('没答复的改动：出现旧版的「尚未保存」提示，500 毫秒后自动再存，存不上隔 500 毫秒再存，存上了提示消失', async t => {
  const saves = harness(t)
  assert.equal(saves.notice(), null)
  saves.set({ pending: unanswered })
  assert.match(saves.notice(), /^画板修改尚未保存。请保持页面打开，检查本机服务后重试。$/)
  await saves.tick(499)
  assert.equal(saves.calls.retry, 0)
  await saves.tick(1)
  assert.equal(saves.calls.retry, 1)
  await saves.tick(500)
  assert.equal(saves.calls.retry, 2, '存不上就再等 500 毫秒')
  saves.service.saves = true
  await saves.tick(500)
  assert.equal(saves.calls.retry, 3)
  assert.equal(saves.notice(), null)
  await saves.tick(5000)
  assert.equal(saves.calls.retry, 3, '存上了就不再存')
})

test('手势进行中、正在提交时不自动再存；和服务端对不上的改动等备份（#398），不自动再存', async t => {
  const saves = harness(t)
  saves.set({ pending: unanswered, isGestureActive: true })
  await saves.tick(2000)
  assert.equal(saves.calls.retry, 0)
  saves.set({ isGestureActive: false, isSubmitting: true })
  await saves.tick(2000)
  assert.equal(saves.calls.retry, 0)
  saves.set({ isSubmitting: false, pending: { ...unanswered, reason: 'conflict' } })
  await saves.tick(2000)
  assert.equal(saves.calls.retry, 0)
  assert.match(saves.notice(), /^画板修改尚未保存/, '对不上的改动也还没存上')
})

test('选择状态和视角存不上也提示；「重试保存」同时重存画板、选择状态和视角；有没存上的就拦下关页面', async t => {
  const saves = harness(t)
  saves.guard.report('selection', new Error('选择状态尚未保存：没有回应'))
  saves.guard.report('view', new Error('视角尚未保存：没有回应'))
  assert.match(saves.notice(), /^选择状态、视角尚未保存/)
  saves.set({ pending: unanswered })
  assert.match(saves.notice(), /^选择状态、视角、画板修改尚未保存/)
  saves.host.children[0].children[1].dispatchEvent(new Event('click'))
  await settle()
  assert.deepEqual([saves.calls.retry, saves.calls.side], [1, 1])
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true })
    saves.document.defaultView.dispatchEvent(event)
    return event.defaultPrevented
  }
  assert.equal(leave(), true)
  saves.service.saves = true
  saves.host.children[0].children[1].dispatchEvent(new Event('click'))
  await settle()
  saves.guard.report('selection', null)
  saves.guard.report('view', null)
  assert.equal(saves.notice(), null)
  assert.equal(leave(), false)
  saves.set({ isSubmitting: true })
  assert.equal(leave(), true, '正在存也拦下')
})

test('切换画板、关窗口前（hiCanvasPrepareNavigation）：等排队的都存完；没存上的再存一次，还存不上或正在画就不放行', async t => {
  const saves = harness(t)
  const prepare = saves.document.defaultView.hiCanvasPrepareNavigation
  assert.equal(typeof prepare, 'function')
  await prepare()
  assert.equal(saves.calls.idle, 1)
  saves.set({ pending: unanswered })
  await assert.rejects(prepare(), /^Error: 画板修改尚未保存：本机服务没有答复。$/)
  assert.equal(saves.calls.retry, 1)
  saves.service.saves = true
  await prepare()
  assert.equal(saves.calls.retry, 2)
  saves.set({ isGestureActive: true })
  await assert.rejects(prepare(), /保存期间画板又有修改，请稍后再切换。/)
  saves.guard.dispose()
  assert.equal(saves.document.defaultView.hiCanvasPrepareNavigation, undefined)
  assert.equal(saves.host.children.length, 0)
})
