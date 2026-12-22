import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { keysBack } from '../src/image-models/keys-back.js'

test('模型没存上：焦点回到保存前打字的那一格；已经点到别处、那一格已经没了就不动 (#723)', () => {
  const given = [], page = { body: {} }, field = { ownerDocument: page, isConnected: true, focus: options => given.push(options) }
  for (const active of [page.body, null]) { page.activeElement = active; keysBack(field) }
  assert.deepEqual(given, [{ preventScroll: true }, { preventScroll: true }])
  page.activeElement = {}
  keysBack(field)
  page.activeElement = page.body
  keysBack({ ...field, isConnected: false })
  keysBack(null)
  assert.equal(given.length, 2)
})
