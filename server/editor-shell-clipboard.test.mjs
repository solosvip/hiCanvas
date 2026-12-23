import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEditorSession, createCanvasInteraction, createClipboardContent, encodeClipboardContent } from '../engine/index.js'
import { createWindowClipboard } from '../src/new-editor/clipboard.js'
import { memoryHost, shape } from './fixtures/editor-session-fixture.mjs'

// The board's clipboard in the Swift shell (#635), on a stand-in window: WebKit gives the page what
// is on the clipboard only in the paste event of the system's paste, so the page never reads it
// itself; the page's own 粘贴 asks the shell for the system's paste, ⌘V is left to the menu's.
function shellWindow(t, { shellPaste = async () => {}, asPressed, copies = true } = {}) {
  const view = new EventTarget(), doc = new EventTarget(), timers = [], put = []
  let htmlRead = 0
  view.navigator = Object.defineProperty({}, 'clipboard', { get() { throw new Error('the page must not read the clipboard itself') } })
  Object.assign(view, { setTimeout: run => timers.push(run), clearTimeout() {} })
  // The HTML of a paste is read through the document; counted, and refused.
  doc.implementation = { createHTMLDocument() { htmlRead++; throw new Error('the HTML was read') } }
  doc.defaultView = view
  // An event as WebKit sends it: through the window first, then on to the document unless stopped.
  const fire = event => { view.dispatchEvent(event); if (!event.cancelBubble) doc.dispatchEvent(event); return event }
  const clipboardEvent = (type, formats = {}, timeStamp) => {
    const event = new Event(type, { cancelable: true })
    if (timeStamp !== undefined) Object.defineProperty(event, 'timeStamp', { value: timeStamp })
    event.clipboardData = {
      types: Object.keys(formats), files: [], getData: type => formats[type] ?? '',
      setData(type, text) { put.push([type, text]) },
    }
    return event
  }
  // A copy event only within WebKit's second after the person's input (`copies`).
  doc.execCommand = command => {
    if (command !== 'copy' || !copies) return false
    fire(clipboardEvent('copy'))
    return true
  }
  const reached = []
  for (const type of ['copy', 'paste']) doc.addEventListener(type, () => reached.push(type))
  const page = { view, doc, fire, clipboardEvent, timers, put, reached, htmlRead: () => htmlRead, let: value => { copies = value } }
  const shell = { shellPaste: () => shellPaste(page), ...asPressed && { asPressed: act => asPressed(act, page) } }
  return { ...page, adapter: createWindowClipboard({ host: { ownerDocument: doc }, transport: {}, ...shell }) }
}

async function board(t, adapter) {
  const host = memoryHost()
  await host.remote([shape('one', { x: 100, y: 160, props: { w: 100, h: 80 } }), shape('two', { x: 340, y: 260, props: { w: 80, h: 120 } })])
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:discrete' })
  t.after(() => session.dispose())
  const ui = createCanvasInteraction({ session, camera: { x: 0, y: 0, z: 1 }, viewport: { w: 1000, h: 700 }, clipboard: adapter.port, boardId: 'synthetic' })
  t.after(() => ui.dispose())
  const detach = adapter.attach(ui); t.after(detach)
  ui.setInputContext({ owner: 'canvas' })
  return { ui, session, host, pastes: () => host.commits.filter(commit => commit.commands[0].type === 'paste_content').length }
}
const idle = async ui => { for (let i = 0; i < 100 && ui.state.get().clipboardBusy; i++) await new Promise(resolve => setImmediate(resolve)) }

test('Swift 外壳：页面自己的「粘贴」请外壳代为粘贴，只从那次粘贴事件里拿内容，不自己读剪贴板，只贴一次', async t => {
  let asked = 0, formats = null
  const page = shellWindow(t, {
    shellPaste: async ({ fire, clipboardEvent }) => { asked++; setImmediate(() => fire(clipboardEvent('paste', formats))) },
  })
  const { ui, session, pastes } = await board(t, page.adapter)
  ui.select('all')
  formats = encodeClipboardContent(createClipboardContent(session.store.getStoreSnapshot(), ui.state.get().selectedIds, { boardId: 'synthetic' }))
  assert.equal((await ui.runAction('paste')).status, 'applied')
  assert.equal(asked, 1)
  assert.equal(pastes(), 1)
  // The paste event went to the read that asked for it, not on to the board's own paste.
  assert.deepEqual(page.reached, [])
  assert.equal(ui.state.get().selectedIds.length, 2)
})

test('外壳不肯替页面粘贴（不是人刚按的），或两秒内没等到粘贴事件：请人再粘贴一次，画板不动', async t => {
  const refused = shellWindow(t, { shellPaste: async () => { throw new Error('The page’s paste did not follow the person’s click or key.') } })
  const first = await board(t, refused.adapter)
  await assert.rejects(first.ui.runAction('paste'), /再粘贴一次/)
  assert.equal(first.pastes(), 0)
  const silent = shellWindow(t)
  const second = await board(t, silent.adapter)
  const pending = second.ui.runAction('paste')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(silent.timers.length, 1)
  silent.timers[0]()
  await assert.rejects(pending, /再粘贴一次/)
  // A paste event after that is the board's ordinary paste, not the read given up.
  assert.equal(second.pastes(), 0)
})

test('Swift 外壳：复制把格式原样放进页面自己的复制事件；WebKit 不再给复制事件时请人再复制一次', async t => {
  const page = shellWindow(t)
  const { ui } = await board(t, page.adapter)
  ui.select('all')
  assert.equal((await ui.runAction('copy')).status, 'copied')
  assert.deepEqual(page.put.map(([type]) => type), ['text/plain', 'text/html'])
  assert.match(page.put[1][1], /^<div data-hicanvas-clipboard="/)
  // The copy event was the page's own: the board's copy did not run again on it.
  assert.deepEqual(page.reached, [])
  const late = shellWindow(t, { copies: false })
  const other = await board(t, late.adapter)
  other.ui.select('all')
  await assert.rejects(other.ui.runAction('copy'), /再复制一次/)
  assert.deepEqual(late.put, [])
})

test('过了 WebKit 给的那一秒才拿到要复制的内容：请外壳代按一下，照样进剪贴板（#835）', async t => {
  // The page may copy only while the shell runs its script.
  const pressing = async (act, page) => {
    await null
    page.let(true)
    try { return act() } finally { page.let(false) }
  }
  const late = shellWindow(t, { copies: false, asPressed: pressing })
  const { ui } = await board(t, late.adapter)
  ui.select('all')
  assert.equal((await ui.runAction('copy')).status, 'copied')
  assert.deepEqual(late.put.map(([type]) => type), ['text/plain', 'text/html'])
  assert.deepEqual(late.reached, [])
  const failed = await board(t, shellWindow(t, { asPressed: async () => { throw new Error('synthetic') } }).adapter)
  failed.ui.select('all')
  await assert.rejects(failed.ui.runAction('copy'), /再复制一次/)
})

test('⌘V、⌘⇧V 留给外壳的菜单；⌘⇧V 后一秒内的粘贴事件只贴字；菜单的复制、剪切、粘贴一直可用', async t => {
  const page = shellWindow(t)
  const { ui, session, pastes } = await board(t, page.adapter)
  const key = (key, extra = {}) => Object.assign(new Event('keydown'), { key, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, ...extra })
  const leaves = page.adapter.leavesKey
  assert.equal(leaves(key('v')), true)
  assert.equal(leaves(key('V', { shiftKey: true })), true)
  for (const other of [key('c'), key('v', { altKey: true }), key('v', { metaKey: false, ctrlKey: true }), key('v', { ctrlKey: true })]) {
    assert.equal(leaves(other), false, JSON.stringify(other))
  }
  // ⌘⇧V, then the paste event the menu's item fires: the words alone, the HTML not looked at.
  const shifted = key('V', { shiftKey: true })
  Object.defineProperty(shifted, 'timeStamp', { value: 1000 })
  page.view.dispatchEvent(shifted)
  const formats = { 'text/plain': '粗体字', 'text/html': '<p><b>粗体</b>字</p>' }
  assert.equal(page.fire(page.clipboardEvent('paste', formats, 1400)).defaultPrevented, true)
  await idle(ui)
  assert.equal(pastes(), 1)
  assert.equal(page.htmlRead(), 0)
  assert.equal(session.store.get(ui.state.get().selectedIds[0]).props.richText.content[0].content[0].text, '粗体字')
  // More than a second later, the same paste is as it is, its HTML read.
  page.fire(page.clipboardEvent('paste', formats, 2500))
  await idle(ui)
  assert.ok(page.htmlRead() > 0)
  for (const type of ['beforecopy', 'beforecut', 'beforepaste']) {
    assert.equal(page.fire(new Event(type, { cancelable: true })).defaultPrevented, true, type)
  }
})

test('不在 Swift 外壳（Electron、浏览器）：按键、菜单和读写剪贴板一律照旧', async t => {
  const doc = new EventTarget(), view = new EventTarget(), reads = []
  view.navigator = { clipboard: { async read() { reads.push('read'); return [] }, async write() {} } }
  doc.defaultView = view
  const adapter = createWindowClipboard({ host: { ownerDocument: doc }, transport: {} })
  const { ui } = await board(t, adapter)
  assert.equal(adapter.leavesKey(Object.assign(new Event('keydown'), { key: 'v', metaKey: true })), false)
  for (const type of ['beforecopy', 'beforecut', 'beforepaste']) {
    const event = new Event(type, { cancelable: true })
    doc.dispatchEvent(event)
    assert.equal(event.defaultPrevented, false, type)
  }
  await ui.runAction('paste')
  assert.deepEqual(reads, ['read'])
})
