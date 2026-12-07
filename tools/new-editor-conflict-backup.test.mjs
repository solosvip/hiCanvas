import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { atom } from '@tldraw/state'
import { offerConflictBackup } from '../src/new-editor/conflict-backup.js'
import { appError } from '../src/app-language.js'
import { memoryHost, shape, update, snapshotOf, unreachable } from '../server/fixtures/editor-session-fixture.mjs'

// #398: work the service will not take is backed up before the latest board replaces it, as in
// the old app. The smallest DOM the notice needs; its look is checked in a window.
class Element extends EventTarget {
  children = []
  parent = null
  textContent = ''
  disabled = false
  constructor(document) { super(); this.ownerDocument = document }
  setAttribute() {}
  append(...children) { children.forEach(child => { child.parent = this; this.children.push(child) }) }
  prepend(child) { child.parent = this; this.children.unshift(child) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null }
}
// The store tells its listeners a frame later, as in a page.
globalThis.requestAnimationFrame ??= callback => setTimeout(callback, 16)
globalThis.cancelAnimationFrame ??= id => clearTimeout(id)
const settle = () => new Promise(resolve => setTimeout(resolve, 40))
const CONFLICT = '画布已被其他操作更新，当前修改尚未保存。请先备份，再加载最新画布。'

// A board whose shape the window moved while the service did not answer, and someone else moved
// meanwhile: the window's move is stuck in a conflict.
async function conflicted(t, { backup = async store => structuredClone(store.getStoreSnapshot().store), language } = {}) {
  const host = memoryHost(executeCanvasCommands(createCanvasSnapshot(), [shape('shared')]).snapshot)
  const commit = host.transport.commit, read = host.transport.read
  let down = false, unreadable = null, gate = null
  host.transport.commit = async request => { if (down) throw unreachable(); return commit(request) }
  host.transport.read = async () => { await gate; if (unreadable) throw unreadable; return read() }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:conflict-test' })
  t.after(() => session.dispose())
  const document = { createElement() { return new Element(this) } }
  const notices = new Element(document), forgotten = []
  notices.append(new Element(document))
  let forgetFails = null, forgetGate = null
  const forgetHistory = async () => { await forgetGate; if (forgetFails) throw forgetFails; forgotten.push(true) }
  const stop = offerConflictBackup({ notices, session, forgetHistory, backup, ...language && { language } })
  t.after(stop)
  async function conflict(x, y) {
    down = true
    await draw(session, update('shared', { x }))
    down = false
    await host.remote([update('shared', { y })])
    await session.whenIdle()
    assert.equal(session.state.get().pending.reason, 'conflict')
  }
  await conflict(25, 99)
  const notice = () => notices.children.find(child => child.children.length === 3) ?? null
  const parts = () => { const [message, save, reload] = notice().children; return { message, save, reload } }
  const press = async name => { parts()[name].dispatchEvent(new Event('click')); await settle() }
  return {
    host, session, notices, notice, parts, press, forgotten, stop, conflict,
    unreadable: error => { unreadable = error }, forgetFails: error => { forgetFails = error },
    // Hold every read, or the forgetting of the history, until the returned function is called.
    holdReads: () => {
      let release
      gate = new Promise(resolve => { release = resolve })
      return () => { gate = null; release() }
    },
    holdForget: () => {
      let release
      forgetGate = new Promise(resolve => { release = resolve })
      return () => { forgetGate = null; release() }
    },
  }
}
const draw = async (session, ...commands) => { session.beginGesture(); session.preview(commands); return session.commitGesture() }
const at = session => { const { x, y } = session.store.get('shape:shared'); return [x, y] }

test('冲突时出现旧版的提示，排在别的提示前面；备份前不能加载，备份后加载最新画布、清掉本窗口的撤销记录，提示消失', async t => {
  const board = await conflicted(t)
  assert.equal(board.notices.children[0], board.notice())
  const { message, save, reload } = board.parts()
  assert.deepEqual([message.textContent, save.textContent, reload.textContent], [CONFLICT, '备份当前修改', '加载最新画布'])
  assert.equal(reload.disabled, true)
  await board.press('reload')
  assert.deepEqual(at(board.session), [25, 0], '没备份就不加载')
  assert.equal(board.forgotten.length, 0)
  await board.press('save')
  assert.equal(message.textContent, '备份已保存到下载目录。现在可以加载最新画布。')
  assert.equal(reload.disabled, false)
  await board.press('reload')
  assert.deepEqual(at(board.session), [0, 99])
  assert.deepEqual(snapshotOf(board.session), board.host.current().snapshot)
  assert.equal(board.session.state.get().pending, null)
  assert.equal(board.forgotten.length, 1)
  assert.equal(board.notice(), null)
})

test('备份里存的是画面上的改动；备份以后又改，要再备份才能加载；备份期间改的也一样', async t => {
  let saved = null, during = null
  const board = await conflicted(t, { backup: async store => {
    saved = structuredClone(store.getStoreSnapshot().store)
    await during?.()
    return saved
  } })
  await board.press('save')
  assert.deepEqual([saved['shape:shared'].x, saved['shape:shared'].y], [25, 0])
  await draw(board.session, update('shared', { x: 40 }))
  await settle()
  const { message, reload } = board.parts()
  assert.equal(reload.disabled, true)
  assert.equal(message.textContent, '画布又有新修改，请再次备份后加载最新画布。', '一改就说要再备份')
  await board.press('reload')
  assert.equal(message.textContent, '画布又有新修改，请再次备份后加载最新画布。')
  assert.deepEqual(at(board.session), [40, 0])
  during = () => draw(board.session, update('shared', { x: 60 }))
  await board.press('save')
  assert.equal(message.textContent, '备份已保存；画布又有新修改，请再次备份后加载最新画布。')
  assert.equal(reload.disabled, true)
  during = null
  await board.press('save')
  assert.equal(reload.disabled, false)
  await board.press('reload')
  assert.deepEqual(at(board.session), [0, 99])
})

test('读最新画布的时候又改了：不加载，要再备份；备份后又改、服务也读不到时，先说要再备份', async t => {
  const board = await conflicted(t)
  await board.press('save')
  const release = board.holdReads()
  board.parts().reload.dispatchEvent(new Event('click'))
  board.session.beginGesture()
  board.session.preview([update('shared', { x: 45 })])
  release()
  await settle()
  board.session.cancelGesture()
  assert.equal(board.parts().message.textContent, '画布又有新修改，请再次备份后加载最新画布。')
  assert.equal(board.session.state.get().pending.reason, 'conflict')
  assert.equal(board.forgotten.length, 0)
  const again = await conflicted(t)
  await again.press('save')
  await draw(again.session, update('shared', { x: 50 }))
  again.unreadable(unreachable())
  await again.press('reload')
  assert.equal(again.parts().message.textContent, '画布又有新修改，请再次备份后加载最新画布。')
})

test('清撤销记录的时候又存进一笔：不放弃，这一笔留在画面上，要再备份', async t => {
  const board = await conflicted(t)
  await board.press('save')
  const release = board.holdForget()
  board.parts().reload.dispatchEvent(new Event('click'))
  await settle()
  await draw(board.session, update('shared', { x: 45 }))
  release()
  await settle()
  assert.equal(board.forgotten.length, 1)
  assert.equal(at(board.session)[0], 45, '备份里没有的这一笔没被放弃')
  assert.equal(board.parts().message.textContent, '画布又有新修改，请再次备份后加载最新画布。')
  assert.equal(board.parts().reload.disabled, true)
})

test('正拖着的时候按加载：不清撤销记录、不加载，说明原因；松手后再按就加载', async t => {
  const board = await conflicted(t)
  await board.press('save')
  board.session.beginGesture()
  await board.press('reload')
  assert.equal(board.parts().message.textContent, '加载失败，当前修改仍保留在画布中：请先结束当前操作，再加载最新画布。')
  assert.equal(board.forgotten.length, 0)
  assert.equal(board.parts().reload.disabled, false)
  board.session.cancelGesture()
  await board.press('reload')
  assert.deepEqual(at(board.session), [0, 99])
})

test('有了备份以后，画板再怎么改也只比对一次', async t => {
  const board = await conflicted(t)
  await board.press('save')
  const read = board.session.store.getStoreSnapshot.bind(board.session.store)
  let reads = 0
  board.session.store.getStoreSnapshot = () => { reads++; return read() }
  t.after(() => { board.session.store.getStoreSnapshot = read })
  for (const x of [30, 31, 32, 33]) { await draw(board.session, update('shared', { x })); await settle() }
  assert.equal(reads, 1)
  assert.equal(board.parts().reload.disabled, true)
})

test('备份失败、读不到最新画布、清不掉撤销记录：改动都留在画面上并说明原因，可以再试', async t => {
  const failing = await conflicted(t, { backup: async () => { throw new Error('备份未保存，请重试。') } })
  await failing.press('save')
  assert.equal(failing.parts().message.textContent, '备份失败，当前修改仍保留在画布中：备份未保存，请重试。')
  assert.equal(failing.parts().reload.disabled, true)
  const board = await conflicted(t)
  await board.press('save')
  board.unreadable(unreachable())
  await board.press('reload')
  assert.equal(board.parts().message.textContent, '加载失败，当前修改仍保留在画布中：本机服务没有回应')
  assert.equal(board.parts().reload.disabled, false)
  board.unreadable(null)
  board.forgetFails(new Error('本机服务拒绝了这次请求（500）。'))
  await board.press('reload')
  assert.equal(board.parts().message.textContent, '加载失败，当前修改仍保留在画布中：本机服务拒绝了这次请求（500）。')
  assert.deepEqual(at(board.session), [25, 0])
  assert.equal(board.session.state.get().pending.reason, 'conflict')
  board.forgetFails(null)
  await board.press('reload')
  assert.deepEqual(at(board.session), [0, 99])
  assert.equal(board.notice(), null)
})

test('服务端拒收没存上的改动：照样先备份再加载，提示里说出服务端的原因', async t => {
  const host = memoryHost(), commit = host.transport.commit
  let down = true
  host.transport.commit = async request => { if (down) throw unreachable(); return commit(request) }
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:conflict-test' })
  t.after(() => session.dispose())
  const document = { createElement() { return new Element(this) } }, notices = new Element(document)
  t.after(offerConflictBackup({ notices, session, forgetHistory: async () => {}, backup: async store => store.getStoreSnapshot().store }))
  await draw(session, shape('a'))
  down = false
  host.beforeCommit(() => { throw Object.assign(new Error('服务端拒收。'), { code: 'invalid-input' }) })
  await draw(session, shape('b'))
  assert.equal(session.state.get().pending.reason, 'rejected')
  const message = notices.children[0].children[0]
  assert.equal(message.textContent, '本机服务没有收下当前修改：服务端拒收。请先备份，再加载最新画布。')
  // Then someone else's change and one more stroke: now it is a conflict, and the notice says so.
  host.beforeCommit(null)
  await host.remote([shape('b'), update('b', { y: 5 })])
  await draw(session, shape('d'))
  await session.whenIdle()
  assert.equal(session.state.get().pending?.reason, 'conflict')
  await settle()
  assert.equal(message.textContent, CONFLICT)
})

test('关掉以后提示收走，之后的冲突也不再出提示', async t => {
  const board = await conflicted(t)
  board.stop()
  assert.equal(board.notice(), null)
  board.session.discardPending()
  await board.conflict(70, 120)
  assert.equal(board.notice(), null)
})

test('界面语言是英文时说明和两个按钮是英文；换语言时就地换，按钮能不能按照旧；失败的原因照它的语言说（#540）', async t => {
  const language = atom('interface language', 'en')
  const f = await conflicted(t, { language: () => language.get(), backup: async () => { throw appError('backupNotSaved') } })
  assert.deepEqual([f.parts().message.textContent, f.parts().save.textContent, f.parts().reload.textContent], [
    'The canvas was changed elsewhere and your changes aren’t saved yet. Back them up first, then load the latest canvas.',
    'Back Up Changes', 'Load Latest Canvas',
  ])
  await f.press('save')
  assert.equal(f.parts().message.textContent, 'The backup failed; your changes are still on the canvas: The backup wasn’t saved. Try again.')
  language.set('zh-cn')
  assert.deepEqual([f.parts().message.textContent, f.parts().save.textContent, f.parts().reload.textContent, f.parts().reload.disabled], [
    '备份失败，当前修改仍保留在画布中：备份未保存，请重试。', '备份当前修改', '加载最新画布', true,
  ])
})
