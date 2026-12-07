import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { atom } from '@tldraw/state'
import { createToasts, TOAST_TIME } from '../src/new-editor/toasts.js'

// The smallest DOM the notices need; their look is checked in a window (host-check.mjs).
class Element extends EventTarget {
  children = []
  parent = null
  attributes = {}
  dataset = {}
  textContent = ''
  innerHTML = ''
  constructor(document, tag) { super(); this.ownerDocument = document; this.tag = tag }
  setAttribute(name, value) { this.attributes[name] = value }
  append(...children) { children.forEach(child => { child.parent = this; this.children.push(child) }) }
  replaceChildren(...children) { this.children = []; this.append(...children) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null }
}
// A clock moved by hand.
function setup({ language } = {}) {
  const document = { createElement(tag) { return new Element(this, tag) } }
  const list = new Element(document, 'ol'), timers = new Map()
  let time = 0, next = 1
  const setTimer = (fn, ms) => { timers.set(next, { fn, at: time + ms }); return next++ }
  const clearTimer = id => timers.delete(id)
  const advance = ms => {
    time += ms
    for (const [id, timer] of [...timers]) if (timer.at <= time) { timers.delete(id); timer.fn() }
  }
  const toasts = createToasts(list, { setTimer, clearTimer, now: () => time, ...language && { language } })
  const shown = () => list.children.map(li => {
    const [icon, text, close] = li.children
    return { severity: li.dataset.severity, icon: /<svg/.test(icon.innerHTML), words: text.children.map(p => p.textContent), close: close.textContent }
  })
  return { list, toasts, advance, shown }
}
const send = (element, type) => element.dispatchEvent(new Event(type))

test('提示条：图标、标题、说明和「关闭」；新的排在下面；整列一有变化就读出来，每条仍是普通列表项', () => {
  const f = setup()
  f.toasts.show({ id: 'a', title: '等待 Agent 连接', description: '请求已保存。', keepOpen: true })
  f.toasts.show({ id: 'b', title: '画板任务未完成', description: '合成失败原因。', severity: 'error', keepOpen: true })
  assert.deepEqual(f.shown(), [
    { severity: 'info', icon: true, words: ['等待 Agent 连接', '请求已保存。'], close: '关闭' },
    { severity: 'error', icon: true, words: ['画板任务未完成', '合成失败原因。'], close: '关闭' },
  ])
  assert.equal(f.list.attributes['aria-live'], 'assertive')
  assert.deepEqual(f.list.children.map(li => [li.tag, li.attributes.role]), [['li', undefined], ['li', undefined]])
  f.toasts.show({ id: 'c', title: '画板任务已完成' })
  assert.deepEqual(f.shown()[2].words, ['画板任务已完成'], '没有说明就只有标题')
})

test('不需要留着的 4 秒后收走；要留着的一直在，按「关闭」马上收走', () => {
  const f = setup()
  f.toasts.show({ id: 'gone', title: 'Agent 正在制作' })
  f.toasts.show({ id: 'kept', title: '等待 Agent 连接', keepOpen: true })
  f.advance(TOAST_TIME - 1)
  assert.equal(f.list.children.length, 2)
  f.advance(1)
  assert.deepEqual(f.shown().map(toast => toast.words[0]), ['等待 Agent 连接'])
  f.advance(60000)
  assert.equal(f.list.children.length, 1)
  send(f.list.children[0].children[2], 'click')
  assert.equal(f.list.children.length, 0)
})

test('指针或键盘停在提示上时不走时间，离开后走完剩下的', () => {
  const f = setup()
  f.toasts.show({ id: 'a', title: 'Agent 正在制作' })
  const [toast] = f.list.children
  f.advance(1000)
  send(toast, 'pointerenter')
  f.advance(30000)
  assert.equal(f.list.children.length, 1, '指针在上面')
  send(toast, 'focusin')
  send(toast, 'pointerleave')
  f.advance(30000)
  assert.equal(f.list.children.length, 1, '键盘还在上面')
  send(toast, 'focusout')
  f.advance(TOAST_TIME - 1000 - 1)
  assert.equal(f.list.children.length, 1)
  f.advance(1)
  assert.equal(f.list.children.length, 0)
})

test('同一条再出现：在原位置换掉内容，重新计时；改成要留着就不再收走', () => {
  const f = setup()
  f.toasts.show({ id: 'a', title: '等待 Agent 连接', keepOpen: true })
  f.toasts.show({ id: 'b', title: '别的提示', keepOpen: true })
  f.advance(3000)
  f.toasts.show({ id: 'a', title: 'Agent 正在制作' })
  assert.deepEqual(f.shown().map(toast => toast.words[0]), ['Agent 正在制作', '别的提示'])
  f.advance(TOAST_TIME - 1)
  assert.equal(f.list.children.length, 2)
  f.toasts.show({ id: 'a', title: '画板任务未完成', severity: 'error', keepOpen: true })
  f.advance(60000)
  assert.deepEqual(f.shown().map(toast => [toast.words[0], toast.severity]), [['画板任务未完成', 'error'], ['别的提示', 'info']])
})

test('换内容时「关闭」和图标原地不动，键盘停在「关闭」上不会丢', () => {
  const f = setup()
  f.toasts.show({ id: 'a', title: '等待 Agent 连接', keepOpen: true })
  const [li] = f.list.children, [icon, , close] = li.children
  f.toasts.show({ id: 'a', title: 'Agent 正在制作' })
  assert.equal(li.children[0], icon)
  assert.equal(li.children[2], close)
  assert.deepEqual(f.shown()[0].words, ['Agent 正在制作'])
})

test('按「关闭」收走的那条，离开时失去焦点也不会再计时，收走之后同一条再出现的', () => {
  const f = setup()
  f.toasts.show({ id: 'a', title: 'Agent 正在制作' })
  const [li] = f.list.children
  send(li, 'focusin')
  send(li.children[2], 'click')
  send(li, 'focusout')
  f.toasts.show({ id: 'a', title: '画板任务未完成', severity: 'error', keepOpen: true })
  f.advance(60000)
  assert.deepEqual(f.shown().map(toast => toast.words[0]), ['画板任务未完成'])
})

test('关掉以后全部收走，计时也停', () => {
  const f = setup()
  f.toasts.show({ id: 'a', title: 'Agent 正在制作' })
  f.toasts.show({ id: 'b', title: '等待 Agent 连接', keepOpen: true })
  f.toasts.dispose()
  assert.equal(f.list.children.length, 0)
  f.advance(TOAST_TIME)
  f.toasts.remove('a')
})

test('界面语言换成英文：每条提示和「关闭」就地换成英文，剩下的时间照旧；别人说的原因照原样（#540）', () => {
  const language = atom('interface language', 'zh-cn')
  const f = setup({ language: () => language.get() })
  f.toasts.show({ id: 'a', title: words => words.requests.waiting, description: words => words.requests.waitingHint, keepOpen: true })
  f.toasts.show({ id: 'b', title: words => words.requests.working, description: '合成失败原因。' })
  f.advance(TOAST_TIME - 1000)
  assert.deepEqual(f.shown().map(toast => [...toast.words, toast.close]), [
    ['等待 Agent 连接', '请求已保存在本对话。从 REX 中让 Agent 重新连接这个画板，即可继续处理。', '关闭'], ['Agent 正在制作', '合成失败原因。', '关闭'],
  ])
  language.set('en')
  assert.deepEqual(f.shown().map(toast => [...toast.words, toast.close]), [
    ['Waiting for the Agent to connect', 'The request is saved in this conversation. Have the Agent reconnect to this board from REX to carry on.', 'Close'],
    ['The Agent is working on it', '合成失败原因。', 'Close'],
  ])
  f.advance(999)
  assert.equal(f.list.children.length, 2, '换语言不重新计时')
  f.advance(1)
  assert.equal(f.list.children.length, 1)
  f.toasts.dispose()
  language.set('zh-cn')
  assert.equal(f.list.children.length, 0, '收掉以后不再跟着换')
})
