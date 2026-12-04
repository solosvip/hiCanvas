import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { wantsNewEditor } from '../src/new-editor/switch.js'
import { editorActor } from '../src/new-editor/actor.js'

// #395: what the app settles before the new editor opens: whether to use it (the
// development switch) and the editing identity it writes under.
const memory = () => {
  const items = new Map()
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key) }
}

test('开关默认关；?editor=new 打开并记住，?editor=old 关掉', () => {
  const storage = memory()
  assert.equal(wantsNewEditor({ search: '', storage }), false)
  assert.equal(wantsNewEditor({ search: '?conversation=a&editor=new', storage }), true)
  assert.equal(wantsNewEditor({ search: '?conversation=a', storage }), true, '换到画板地址后仍记得')
  assert.equal(wantsNewEditor({ search: '?editor=old', storage }), false)
  assert.equal(wantsNewEditor({ search: '', storage }), false)
})

test('本机偏好用不了时只看这一次的地址', () => {
  const broken = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') }, removeItem() { throw new Error('denied') } }
  assert.equal(wantsNewEditor({ search: '?editor=new', storage: broken }), true)
  assert.equal(wantsNewEditor({ search: '', storage: broken }), false)
  assert.equal(wantsNewEditor({ search: '?editor=new' }), true)
})

test('每个画板在这个窗口有一个编辑身份，刷新后不变，不同画板不同', () => {
  const storage = memory()
  let n = 0
  const next = () => `id-${++n}`
  const first = editorActor('board-a', storage, next)
  assert.equal(first, 'ui:id-1')
  assert.equal(editorActor('board-a', storage, next), first)
  assert.notEqual(editorActor('board-b', storage, next), first)
  assert.match(editorActor('board-c', null, next), /^ui:id-/)
})
