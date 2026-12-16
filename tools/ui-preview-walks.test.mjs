import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { differences, withoutFace } from './ui-preview/walks.mjs'

// #708: the interface's Chinese face leads every font list now; the old readings, taken in the old
// app, have none. It is left out before a part's readings are compared, and nothing else is.
test('the Chinese face is left out of the font lists read, and nothing else', () => {
  const old = { title: { 'font-family': 'Inter, ui-sans-serif, "Segoe UI", sans-serif', 'font-size': '12px' }, rows: [['菜单', 'Inter, sans-serif']] }
  const read = {
    title: { 'font-family': '"hiCanvas CJK", Inter, ui-sans-serif, "Segoe UI", sans-serif', 'font-size': '12px' },
    rows: [['菜单', 'hiCanvas CJK, Inter, sans-serif']],
  }
  assert.deepEqual(differences(read, old).map(d => d.path), ['/title/font-family', '/rows/0/1'])
  assert.deepEqual(differences(withoutFace(read), old), [])
  const larger = structuredClone(read)
  larger.title['font-size'] = '13px'
  assert.deepEqual(differences(withoutFace(larger), old), [{ path: '/title/font-size', actual: '13px', expected: '12px' }])
  assert.deepEqual(withoutFace({ n: 3, none: null, on: true, words: 'hiCanvas' }), { n: 3, none: null, on: true, words: 'hiCanvas' })
})
