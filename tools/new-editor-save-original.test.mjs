import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { saveOriginal } from '../src/new-editor/save-original.js'

// 下载原图 (#443, F22): the old app saves the picture's own file through an address of its own (a
// blob: address), under the name it was put on the board with, or opens it in a window of its own when
// it cannot be read; here a made-up window records what is done.
function fakeDocument({ ok = true, down = false } = {}) {
  const done = [], body = { append: link => done.push(['append', link.href, link.download]) }
  const view = {
    fetch: async src => {
      done.push(['fetch', src])
      if (down) throw new TypeError('Failed to fetch')
      return { ok, status: ok ? 200 : 404, blob: async () => 'the picture' }
    },
    open: (...args) => done.push(['open', ...args]),
    URL: { createObjectURL: blob => { done.push(['address', blob]); return 'blob:picture' }, revokeObjectURL: url => done.push(['revoke', url]) },
    setTimeout: (act, wait) => { done.push(['wait', wait]); act() },
  }
  const document = {
    defaultView: view, body,
    createElement: () => ({ click() { done.push(['click', this.href, this.download]) }, remove() { done.push(['remove']) } }),
  }
  return { document, done }
}

test('下载原图：读出原图文件，经自己的地址按原来的名字交给浏览器保存，再收回地址', async () => {
  const { document, done } = fakeDocument()
  await saveOriginal(document, { src: '/api/assets/a.svg', name: 'Synthetic grid' })
  assert.deepEqual(done, [
    ['fetch', '/api/assets/a.svg'], ['address', 'the picture'], ['append', 'blob:picture', 'Synthetic grid'], ['click', 'blob:picture', 'Synthetic grid'],
    ['wait', 0], ['remove'], ['revoke', 'blob:picture'],
  ])
})

test('原图读不到（找不到或连不上）：在新窗口打开它的地址，不另存东西', async () => {
  for (const trouble of [{ ok: false }, { down: true }]) {
    const { document, done } = fakeDocument(trouble)
    await saveOriginal(document, { src: '/api/assets/gone.svg', name: 'gone.svg' })
    assert.deepEqual(done, [['fetch', '/api/assets/gone.svg'], ['open', '/api/assets/gone.svg', '_blank', 'noopener,noreferrer']])
  }
})
