import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { Duplex } from 'node:stream'
import { createCanvasMiddleware } from './routes.mjs'

async function setup(t) {
  let dns = 0, storage = 0
  const boundary = {
    createResolver: () => ({ async resolve4() { dns++; return ['8.8.8.8'] }, async resolve6() { return [] }, cancel() {} }),
    connectTcp() { throw Error('Unexpected HTTP target') },
    connectTls(config) {
      const socket = new Duplex({ read() {}, write(_bytes, _encoding, done) {
        const body = '<head><title>Synthetic</title></head>'
        queueMicrotask(() => { if (!socket.destroyed) { socket.push(`HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`); socket.push(null) } })
        done()
      } })
      Object.assign(socket, { remoteAddress: config.host, remotePort: config.port, authorized: true, getPeerCertificate: () => ({ subjectaltname: 'DNS:site.example.net' }) })
      socket.setKeepAlive = socket.setNoDelay = socket.setTimeout = () => socket
      queueMicrotask(() => socket.emit('secureConnect'))
      return socket
    },
  }
  const workspace = new Proxy({ root: '/unused-preview-workspace' }, { get(target, key) { if (key in target) return target[key]; return () => { storage++; throw Error('Read-only preview touched storage') } } })
  const middleware = createCanvasMiddleware({ workspace, bookmarkOptions: { boundary } })
  const server = createServer((req, res) => middleware(req, res, () => { res.writeHead(404); res.end('{}') }))
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  t.after(async () => { await middleware.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) })
  return { base: `http://127.0.0.1:${server.address().port}`, get dns() { return dns }, get storage() { return storage } }
}
async function call(f, path = 'preview', body = { url: 'https://site.example.net/' }, headers = {}, method = 'POST') {
  return new Promise((resolve, reject) => {
    const req = request(`${f.base}/api/bookmark/${path}`, { method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json', ...headers } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', chunk => { text += chunk }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(text) }))
    })
    req.on('error', reject); req.end(method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body))
  })
}

test('preview经父门禁返回固定DTO，metadata仍只有三字段，整个过程零存储访问', async t => {
  const f = await setup(t), result = await call(f)
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { metadata: { title: 'Synthetic', description: '', url: 'https://site.example.net/' }, media: { image: { status: 'absent' }, favicon: { status: 'absent' } }, notices: [] })
  assert.equal(result.headers['cache-control'], 'no-store'); assert.equal(result.headers['access-control-allow-origin'], undefined)
  assert.deepEqual(Object.keys((await call(f, 'metadata')).body).sort(), ['description', 'title', 'url'])
  assert.equal(f.storage, 0)
})
test('preview拒绝伪造调用方、任意图片地址/headers/guard以及慢大请求格式，拒绝发生在DNS之前', async t => {
  const f = await setup(t)
  for (const headers of [{ host: 'evil.net' }, { origin: 'https://evil.net' }, { origin: 'http://content.localhost:43396' }, { 'sec-fetch-site': 'cross-site' }, { 'x-hicanvas-client': '' }]) {
    assert.equal((await call(f, 'preview', undefined, headers)).status, 403)
  }
  for (const body of [{ url: 'https://site.example.net/', image: 'http://127.0.0.1/' }, { url: 'https://site.example.net/', headers: {} }, { url: 'https://site.example.net/', guard: {} }, '{', ' '.repeat(12289)]) {
    assert.ok([400, 413].includes((await call(f, 'preview', body)).status))
  }
  assert.equal((await call(f, 'preview', { url: 'http://127.0.0.1/' })).body.error.code, 'target_not_public')
  assert.equal((await call(f, 'preview', undefined, {}, 'GET')).status, 405)
  assert.equal(f.dns, 0); assert.equal(f.storage, 0)
})
test('preview和metadata共享20次额度，不各自给一份；拒绝时不碰DNS和资料', async t => {
  const f = await setup(t)
  for (let n = 0; n < 20; n++) assert.equal((await call(f, n % 2 ? 'preview' : 'metadata')).status, 200)
  const result = await call(f)
  assert.equal(result.status, 429); assert.equal(result.body.error.code, 'rate_limited')
  assert.equal(result.headers['retry-after'], '60'); assert.equal(f.dns, 20); assert.equal(f.storage, 0)
})
