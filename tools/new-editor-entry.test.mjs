import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { editorActor } from '../src/new-editor/actor.js'

// #395: what the app settles before the editor opens: the editing identity it writes under.
const memory = () => {
  const items = new Map()
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key) }
}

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
