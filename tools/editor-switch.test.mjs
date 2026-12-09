import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { editorKey, followEditorSwitch, offerEditorSwitch, switchEditor, wantsNewEditor } from '../src/new-editor/switch.js'
import { menuTemplate } from '../desktop/menu.mjs'
import { desktopWords } from '../desktop/words.mjs'
import { uiText } from '../ui/text.js'
import { uiTextEn } from '../ui/text-en.js'

// #584: the trial of the new editor (#582). The desktop app opens boards in it unless the old one was
// chosen there; the main menu's last row and the shell's menu open the board in the other editor once
// it is saved; every other window follows, so that a board is not written by both.

const memory = (initial = {}) => {
  const items = new Map(Object.entries(initial))
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key) }
}
// A window as the switch sees it: its save before leaving, its reload, its storage events and timers.
function windowLike({ save = async () => {} } = {}) {
  const listeners = new Set(), timers = new Map()
  let next = 0
  const view = {
    reloads: 0, saves: 0,
    hiCanvasPrepareNavigation: async () => { view.saves++; return save() },
    location: { reload: () => { view.reloads++ } },
    addEventListener: (type, listener) => { if (type === 'storage') listeners.add(listener) },
    removeEventListener: (type, listener) => { if (type === 'storage') listeners.delete(listener) },
    setTimeout: (run) => { const id = ++next; timers.set(id, run); return id },
    clearTimeout: id => { timers.delete(id) },
    hear: (key, newValue) => { for (const listener of listeners) listener({ key, newValue }) },
    tick: async () => { const pending = [...timers.values()]; timers.clear(); for (const run of pending) await run() },
    listening: () => listeners.size,
  }
  return view
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

test('桌面应用里默认新编辑器，在那里选过旧的就开旧的；浏览器和别处照旧默认旧编辑器', () => {
  assert.equal(wantsNewEditor({ search: '', storage: memory(), desktop: true }), true)
  assert.equal(wantsNewEditor({ search: '', storage: memory({ [editorKey]: 'old' }), desktop: true }), false)
  assert.equal(wantsNewEditor({ search: '', storage: memory({ [editorKey]: 'new' }), desktop: false }), true)
  assert.equal(wantsNewEditor({ search: '', storage: memory(), desktop: false }), false)
  const storage = memory()
  assert.equal(wantsNewEditor({ search: '?conversation=a&editor=old', storage, desktop: true }), false)
  assert.equal(storage.getItem(editorKey), 'old', '?editor=old 也记住')
  assert.equal(wantsNewEditor({ search: '?conversation=a', storage, desktop: true }), false)
  assert.equal(wantsNewEditor({ search: '?editor=new', storage, desktop: false }), true)
  const broken = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.equal(wantsNewEditor({ search: '', storage: broken, desktop: true }), true, '本机偏好用不了时桌面应用照旧开新编辑器')
  assert.equal(wantsNewEditor({ search: '?editor=old', storage: broken, desktop: true }), false)
})

test('性能对照和内容检查当作旧版打开的窗口，仍是旧编辑器：不带桌面外壳的桥，也不带 ?editor=', () => {
  // The plain windows they open have no shell preload, so no hiCanvasDesktop: the old editor, as before.
  assert.equal(wantsNewEditor({ search: '?conversation=board', storage: memory() }), false)
  for (const file of ['perf/electron.mjs', 'perf/strokes-electron.mjs', 'content-host/edit-electron.mjs', 'content-host/slides-electron.mjs']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /preload/, `${file} 的窗口不能带外壳的 preload`)
    assert.doesNotMatch(source, /editor=new/, file)
  }
  const baseline = readFileSync(new URL('perf-baseline.mjs', import.meta.url), 'utf8')
  assert.match(baseline, /url = `\$\{baseUrl\}\/\?conversation=\$\{conversation\.id\}`/, '旧版一侧的地址只带画板')
  // The packaged app's content check runs in the real shell: it chooses the old editor in its own made-up profile.
  assert.match(readFileSync(new URL('content-desktop-smoke.mjs', import.meta.url), 'utf8'), /hicanvas:editor['"],\s*['"]old/)
})

test('换编辑器：先等画板存好，再记下选择、重新打开；存不了就不换', async () => {
  const view = windowLike(), storage = memory()
  await switchEditor('old', { view, storage })
  assert.deepEqual([view.saves, storage.getItem(editorKey), view.reloads], [1, 'old', 1])

  const refusing = windowLike({ save: async () => { throw new Error('画板没存好') } }), kept = memory({ [editorKey]: 'new' })
  await assert.rejects(switchEditor('old', { view: refusing, storage: kept }), /画板没存好/)
  assert.deepEqual([kept.getItem(editorKey), refusing.reloads], ['new', 0])

  // The home page, with no board, has nothing to save.
  const home = { location: { reload() { home.reloaded = true } } }
  await switchEditor('new', { view: home, storage })
  assert.deepEqual([storage.getItem(editorKey), home.reloaded], ['new', true])
  await assert.rejects(switchEditor('other', { view, storage }))
})

test('别的窗口换了编辑器：这个窗口先存好再重新打开；存不了就隔一会儿再试；同一种不动', async () => {
  const storage = memory({ [editorKey]: 'new' }), view = windowLike()
  const stop = followEditorSwitch({ view, storage, current: 'new', desktop: true })
  view.hear('hicanvas:language', 'en'); await settle()
  view.hear(editorKey, 'new'); await settle()
  assert.deepEqual([view.saves, view.reloads], [0, 0], '别的键、同一种编辑器都不动')
  storage.setItem(editorKey, 'old'); view.hear(editorKey, 'old'); await settle()
  assert.deepEqual([view.saves, view.reloads], [1, 1])
  stop()
  assert.equal(view.listening(), 0)

  let saved = false
  const slow = windowLike({ save: async () => { if (!saved) throw new Error('还没存好') } }), kept = memory({ [editorKey]: 'old' })
  const stopSlow = followEditorSwitch({ view: slow, storage: kept, current: 'new', desktop: true })
  slow.hear(editorKey, 'old'); await settle()
  assert.deepEqual([slow.saves, slow.reloads], [1, 0], '存不了不重开')
  await slow.tick()
  assert.deepEqual([slow.saves, slow.reloads], [2, 0])
  saved = true
  await slow.tick()
  assert.deepEqual([slow.saves, slow.reloads], [3, 1], '存好了就重开')
  stopSlow()

  // Switched back meanwhile: nothing to follow any more.
  const back = windowLike({ save: async () => { throw new Error('还没存好') } }), flip = memory({ [editorKey]: 'old' })
  const stopBack = followEditorSwitch({ view: back, storage: flip, current: 'new', desktop: true })
  back.hear(editorKey, 'old'); await settle()
  flip.setItem(editorKey, 'new'); await back.tick()
  assert.deepEqual([back.saves, back.reloads], [1, 0])
  stopBack()
})

test('给桌面外壳：说这个窗口是哪种编辑器，外壳的菜单调 hiCanvasSwitchEditor 换到另一种', async () => {
  const told = [], view = Object.assign(windowLike(), { hiCanvasDesktop: { setEditor: async value => { told.push(value) } } }), storage = memory()
  const stop = offerEditorSwitch({ view, storage, current: 'old' })
  assert.deepEqual(told, ['old'])
  await view.hiCanvasSwitchEditor()
  assert.deepEqual([storage.getItem(editorKey), view.reloads], ['new', 1])
  stop()
  assert.equal(view.hiCanvasSwitchEditor, undefined)
  // An older shell without the call, or one that refuses it: the page goes on.
  const older = Object.assign(windowLike(), { hiCanvasDesktop: { setEditor: async () => { throw new Error('not allowed') } } })
  offerEditorSwitch({ view: older, storage, current: 'new' })()
  offerEditorSwitch({ view: windowLike(), storage, current: 'new' })()
})

test('外壳菜单：页面说了是哪种编辑器才有换编辑器这一项，写的是另一种；两种语言都有', () => {
  const calls = []
  const open = { connection() {}, licenses() {}, switchEditor: () => calls.push('switch') }
  const app = (language, editor) => menuTemplate(desktopWords(language).menu, open, editor)[0].submenu
  for (const language of ['zh-cn', 'en']) {
    const words = desktopWords(language).menu
    assert.ok(!app(language, null).some(item => item.click === open.switchEditor))
    for (const [editor, label] of [['new', words.oldEditor], ['old', words.newEditor]]) {
      const found = app(language, editor).find(item => item.click === open.switchEditor)
      assert.equal(found?.label, label, `${language} ${editor}`)
    }
  }
  assert.deepEqual([desktopWords('zh-cn').menu.oldEditor, desktopWords('en').menu.newEditor], ['换回旧编辑器', 'Switch to New Editor'])
  assert.ok(desktopWords('zh-cn').cannotSwitch && desktopWords('en').cannotSwitch)
  assert.deepEqual([uiText.mainMenu.oldEditor, uiTextEn.mainMenu.oldEditor], ['换回旧编辑器', 'Switch to Old Editor'])
})
