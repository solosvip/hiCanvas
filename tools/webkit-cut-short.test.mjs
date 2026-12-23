import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { cutShort } from './webkit-cut-short.mjs'

const here = 'http://127.0.0.1:1', read = url => `Fetch API cannot load ${url} due to access control checks.`

test('换页时掐断的读取不算错：只认本应用的接口和画板上的图；没在换页、别的地址、多一个字都照算（#622、#809）', () => {
  const own = ['/api/x', '/c/board/assets/a%20b.png', '/c/board/page-assets/page/a.png', '/assets/a.png', '/page-assets/page/a.png']
  for (const path of own) assert.deepEqual([cutShort(read(here + path), here), cutShort(read(here + path), null)], [true, false], path)
  for (const path of ['/c/board/index.html', '/app-assets/main.js', '/c/a/b/assets/a.png']) assert.equal(cutShort(read(here + path), here), false, path)
  assert.equal(cutShort(read('http://localhost:1/api/x'), here), false)
  assert.equal(cutShort(read('not-a-url'), here), false)
  assert.equal(cutShort(`${read(`${here}/api/x`)} Extra`, here), false)
})

test('换页时掐断的小图不算错：正在读的、正在存的；图片自己的地址、别的来源、缓存别的毛病照算（#809）', () => {
  const image = (url, origin = here) => cutShort(`Cannot load ${url} due to access control checks.`, origin)
  assert.deepEqual([image(`blob:${here}/9f1c`), image(`blob:${here}/9f1c`, null)], [true, false])
  assert.deepEqual([image('blob:http://127.0.0.1:2/9f1c'), image(`${here}/c/board/assets/a.png`)], [false, false])
  // Playwright splits it at the colon, and may lose the space after it.
  for (const said of ['Cache API operation failed: Context is stopped', 'Cache API operation failed:Context is stopped']) {
    assert.deepEqual([cutShort(said, here), cutShort(said, null)], [true, false])
  }
  assert.equal(cutShort('Cache API operation failed: Quota exceeded', here), false)
})
