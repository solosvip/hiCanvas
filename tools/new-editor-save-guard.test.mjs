import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { atom } from '@tldraw/state'
import { guardSaves, noticeShows } from '../src/new-editor/save-guard.js'
import { describe } from '../src/app-language.js'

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
// The 界面语言 the guard is told, changed by a test as it goes.
let language = 'zh-cn'
function harness(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const document = { defaultView: new EventTarget(), createElement() { return new Element(this) } }
  // The notice goes into the column the page gives it, not into the editor's own element.
  const host = new Element(document), notices = new Element(document)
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
  const guard = guardSaves({ host, notices, session, onRetry: () => { calls.side++ }, language: () => language, ...options })
  t.after(() => guard.dispose())
  const notice = () => notices.children[0]?.children[0].textContent ?? null
  const button = () => notices.children[0].children[1]
  const tick = async ms => { t.mock.timers.tick(ms); await settle() }
  return { document, host, notices, set, calls, service, guard, notice, button, tick }
}

// How many retries the session has had once `ms` more have passed.
async function retriesAfter(saves, ms) {
  await saves.tick(ms)
  return saves.calls.retry
}

test('没答复的改动：出现旧版的「尚未保存」提示，500 毫秒后自动再存，存不上就等得更久（最多 5 秒），存上了提示消失', async t => {
  const saves = harness(t)
  assert.equal(saves.notice(), null)
  saves.set({ pending: unanswered })
  assert.match(saves.notice(), /^画板修改尚未保存。请保持页面打开，检查本机服务后重试。$/)
  assert.equal(await retriesAfter(saves, 499), 0)
  assert.equal(await retriesAfter(saves, 1), 1)
  assert.equal(await retriesAfter(saves, 999), 1, '存不上就等 1 秒')
  assert.equal(await retriesAfter(saves, 1), 2)
  assert.equal(await retriesAfter(saves, 1999), 2, '再存不上等 2 秒')
  assert.equal(await retriesAfter(saves, 1), 3)
  assert.equal(await retriesAfter(saves, 4000), 4)
  assert.equal(await retriesAfter(saves, 4999), 4, '最多等 5 秒')
  assert.equal(await retriesAfter(saves, 1), 5)
  saves.service.saves = true
  assert.equal(await retriesAfter(saves, 5000), 6)
  assert.equal(saves.notice(), null)
  assert.equal(await retriesAfter(saves, 20000), 6, '存上了就不再存')
  saves.service.saves = false
  saves.set({ pending: unanswered })
  assert.equal(await retriesAfter(saves, 500), 7, '下次又从 500 毫秒算起')
})

test('等着再存时别人的改动进来，不把再存往后推', async t => {
  const saves = harness(t)
  saves.set({ pending: unanswered })
  await saves.tick(300)
  saves.set({ revision: '2' })
  assert.equal(await retriesAfter(saves, 200), 1)
})

test('提示条只替运行时说它留着的改动为什么没存上：认的是同一个错误，别的错误照样单独说', () => {
  const error = { code: 'conflict', message: '对不上' }, pending = { reason: 'conflict', records: 1, error }
  assert.equal(noticeShows({ pending, lastError: error }), true)
  assert.equal(noticeShows({ pending, lastError: { ...error } }), false, '同样的话也可能是另一回事')
  assert.equal(noticeShows({ pending: null, lastError: error }), false)
  assert.equal(noticeShows({ pending, lastError: null }), false)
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
  // As in the old app: 「重试保存」 leaves a board in conflict alone, the selection and view still go.
  saves.button().dispatchEvent(new Event('click'))
  await settle()
  assert.deepEqual([saves.calls.retry, saves.calls.side], [0, 1])
  await assert.rejects(saves.document.defaultView.hiCanvasPrepareNavigation(), /^Error: 请先处理画板版本冲突。$/)
  saves.set({ pending: { ...unanswered, reason: 'rejected' } })
  await assert.rejects(saves.document.defaultView.hiCanvasPrepareNavigation(), /^Error: 请先处理画板版本冲突。$/)
  assert.equal(saves.calls.retry, 0, '离开前也不替它再存')
})

test('选择状态和视角存不上也提示；「重试保存」同时重存画板、选择状态和视角；有没存上的就拦下关页面', async t => {
  const saves = harness(t)
  saves.guard.report('selection', new Error('没有回应'))
  saves.guard.report('view', new Error('没有回应'))
  assert.match(saves.notice(), /^选择状态、视角尚未保存/)
  saves.set({ pending: unanswered })
  assert.match(saves.notice(), /^选择状态、视角、画板修改尚未保存/)
  saves.button().dispatchEvent(new Event('click'))
  await settle()
  assert.deepEqual([saves.calls.retry, saves.calls.side], [1, 1])
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true })
    saves.document.defaultView.dispatchEvent(event)
    return event.defaultPrevented
  }
  assert.equal(leave(), true)
  saves.service.saves = true
  saves.button().dispatchEvent(new Event('click'))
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
  assert.equal(saves.guard.prepareNavigation, prepare, '画板菜单切换前等的也是它（#446）')
  await prepare()
  assert.equal(saves.calls.idle, 1)
  saves.set({ pending: unanswered })
  await assert.rejects(prepare(), /^Error: 画板修改尚未保存：本机服务没有答复。$/)
  assert.equal(saves.calls.retry, 1)
  // Said where it is shown, in the 界面语言 then (#540); the editing layer's own reasons in #542.
  saves.set({ pending: { reason: 'unsaved', records: 1 } })
  const silent = await prepare().catch(error => error)
  assert.deepEqual([silent.message, describe(silent, 'en')], ['画板修改尚未保存：本机服务没有答复', 'Board changes aren’t saved yet: the local service didn’t reply.'])
  // The desktop shell and the board menu read the message as it is: in the 界面语言 when it refuses.
  language = 'en'
  await assert.rejects(prepare(), { message: 'Board changes aren’t saved yet: the local service didn’t reply.' })
  language = 'zh-cn'
  saves.service.saves = true
  await prepare()
  assert.equal(saves.calls.retry, 4, '每次没存上的都再存一次')
  saves.set({ isGestureActive: true })
  await assert.rejects(prepare(), /保存期间画板又有修改，请稍后再切换。/)
  saves.guard.dispose()
  assert.equal(saves.document.defaultView.hiCanvasPrepareNavigation, undefined)
  assert.deepEqual([saves.notices.children.length, saves.host.children.length], [0, 0])
})

test('正在导出时离开（#907）：外壳问得到话和两个按钮的字；页面自己问，说取消就留下、什么错都不报；没存上的先说没存上', async t => {
  let under = true, broken = 0
  const saves = harness(t, { exporting: () => under, breakOff: () => { broken += 1 } })
  const { defaultView: view } = saves.document, prepare = view.hiCanvasPrepareNavigation, asked = []
  let answer = false
  view.confirm = message => (asked.push(message), answer)
  const question = { message: '正在导出，现在离开会中断。仍要离开？', leave: '离开', stay: '取消' }
  assert.deepEqual(await prepare({ asked: true }), question, '外壳自己弹框')
  language = 'en'
  assert.deepEqual(Object.values(await prepare({ asked: true })).slice(1), ['Leave', 'Cancel'])
  language = 'zh-cn'
  assert.deepEqual(asked, [])
  const refused = await saves.guard.prepareNavigation().catch(error => error)
  assert.deepEqual([asked, refused.stayed], [[question.message], true])
  // Closing the tab asks in the browser's own words.
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true })
    view.dispatchEvent(event)
    return event.defaultPrevented
  }
  assert.equal(leave(), true)
  answer = true
  await saves.guard.prepareNavigation()
  assert.equal(leave(), false, '刚答应离开，浏览器不再问第二遍')
  view.dispatchEvent(new Event('pointerdown'))
  assert.equal(leave(), true, '又在页面上做了别的事（比如取消删画板）：离开时照样问')
  assert.equal(broken, 0, '页面自己问到「好」不用中断：换走时页面本身就没了')
  view.hiCanvasLeave()
  assert.deepEqual([broken, leave()], [1, false], '外壳里点了「离开」：正在导出的中断，不再问')
  view.dispatchEvent(new Event('pointerdown'))
  saves.set({ pending: unanswered })
  asked.length = 0
  await assert.rejects(saves.guard.prepareNavigation(), /画板修改尚未保存/)
  await assert.rejects(prepare({ asked: true }), /画板修改尚未保存/)
  assert.deepEqual(asked, [], '两样都有时只说没保存的那句')
  saves.service.saves = true
  under = false
  assert.equal(await prepare({ asked: true }), undefined)
  assert.equal(leave(), false)
})
