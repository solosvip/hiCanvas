import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { startSlowForwarder } from './renderer-preview/slow-forward.mjs'

const bytes = Buffer.from(Array.from({ length: 512 * 1024 }, (_, i) => i % 251))

// A server that answers one range, as the asset server does, and notes what reached it.
async function upstream() {
  const asked = []
  const server = createServer((request, response) => {
    asked.push([request.url, request.headers.host, request.headers.range])
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(request.headers.range)
    response.writeHead(206, { 'content-type': 'video/mp4', 'content-range': `bytes ${from}-${to}/${bytes.length}` })
    response.end(bytes.subarray(Number(from), Number(to) + 1))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  return { url, asked, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }) }
}

test('转发限速：分段请求照原样转过去、应答原样带回，送得不比设定快；对方中途不要了不出错', async () => {
  const from = await upstream(), slow = await startSlowForwarder(from.url, 1024 * 1024)
  try {
    const started = Date.now()
    const answer = await fetch(`${slow.url}/a/large.mp4?v=1`, { headers: { range: 'bytes=100-307299' } })
    const body = Buffer.from(await answer.arrayBuffer()), took = Date.now() - started
    assert.equal(answer.status, 206)
    assert.equal(answer.headers.get('content-range'), `bytes 100-307299/${bytes.length}`)
    assert.ok(body.equals(bytes.subarray(100, 307300)))
    // 300 KB at 1 MB/s is 0.29 s; the first tenth of a second is allowed at once.
    assert.ok(took >= 150, `${took} 毫秒就送完了`)
    assert.deepEqual(from.asked, [['/a/large.mp4?v=1', new URL(from.url).host, 'bytes=100-307299']])
    const gone = new AbortController()
    const part = await fetch(`${slow.url}/b`, { headers: { range: 'bytes=0-524287' }, signal: gone.signal })
    gone.abort()
    await assert.rejects(part.arrayBuffer())
    assert.equal((await fetch(`${slow.url}/c`, { headers: { range: 'bytes=0-9' } })).status, 206, '下一个请求照常')
  } finally { await slow.close(); await from.close() }
})
