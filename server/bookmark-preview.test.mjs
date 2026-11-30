import '../tools/test-sandbox.mjs'
import test, { after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { Duplex } from 'node:stream'
import { createBookmarkFetcher } from './bookmark-fetch.mjs'
import net from 'node:net'
import tls from 'node:tls'
import { Resolver } from 'node:dns/promises'
import { syncBuiltinESMExports } from 'node:module'
import { readBookmarkImage } from './bookmark-image.mjs'
import { createBookmarkRequest } from './bookmark-request.mjs'
import { rasterFiles } from '../tools/renderer-preview/image-fixtures.js'

let unexpectedNetwork = 0
const deny = () => { unexpectedNetwork++; throw Error('Real network forbidden') }
mock.method(net, 'createConnection', deny); mock.method(tls, 'connect', deny)
mock.method(Resolver.prototype, 'resolve4', deny); mock.method(Resolver.prototype, 'resolve6', deny)
syncBuiltinESMExports()
after(() => { assert.equal(unexpectedNetwork, 0); mock.restoreAll(); syncBuiltinESMExports() })

function fixture(responses, options = {}) {
  const requests = [], sockets = [], lookups = [], connects = []
  const boundary = {
    createResolver: () => ({
      async resolve4(host) { lookups.push(host); return options.answers?.(host) ?? ['8.8.8.8'] },
      async resolve6() { return [] }, cancel() {},
    }), connectTcp: connect, connectTls: connect,
  }
  function connect(config) {
    connects.push(config)
    const socket = new Duplex({ read() {}, write(bytes, _encoding, done) {
      const raw = bytes.toString()
      if (raw.includes('\r\n\r\n')) {
        requests.push(raw)
        const path = /^GET (\S+)/.exec(raw)?.[1]
        options.onRequest?.(path)
        const reply = responses[path]
        queueMicrotask(() => { if (!socket.destroyed && reply) { socket.push(reply); socket.push(null) } })
      }
      done()
    } })
    socket.remoteAddress = config.host; socket.remotePort = config.port; socket.authorized = true
    socket.getPeerCertificate = () => ({ subjectaltname: 'DNS:site.example.net' })
    socket.setNoDelay = socket.setKeepAlive = socket.setTimeout = () => socket
    sockets.push(socket); queueMicrotask(() => socket.emit(config.rejectUnauthorized ? 'secureConnect' : 'connect'))
    return socket
  }
  return { fetcher: createBookmarkFetcher({ boundary, ...options.clock }), request: createBookmarkRequest(boundary), requests, sockets, lookups, connects }
}
const response = (body, mime = 'text/html', extra = '') => {
  const bytes = Buffer.from(body)
  return Buffer.concat([Buffer.from(`HTTP/1.1 200 OK\r\nContent-Type: ${mime}\r\nContent-Length: ${bytes.length}\r\n${extra}Connection: close\r\n\r\n`), bytes])
}

test('preview with no image candidates returns explicit absence without changing the text-only contract', async () => {
  const f = fixture({ '/page': response('<head><title>Plain card</title><meta name="description" content="No pictures"></head>') })
  try {
    assert.deepEqual(await f.fetcher.preview('https://site.example.net/page'), {
      metadata: { title: 'Plain card', description: 'No pictures', url: 'https://site.example.net/page' },
      media: { image: { status: 'absent' }, favicon: { status: 'absent' } }, notices: [],
    })
    assert.deepEqual(await f.fetcher.fetch('https://site.example.net/page'), { title: 'Plain card', description: 'No pictures', url: 'https://site.example.net/page' })
    assert.equal(f.requests.length, 2)
    assert.ok(f.sockets.every(socket => socket.destroyed))
  } finally { f.fetcher.close() }
})

const pngReply = () => response(Buffer.from(rasterFiles.png.base64, 'base64'), 'image/png')
const icoReply = () => response(Buffer.from([0, 0, 1, 0]), 'image/x-icon')
const paths = f => f.requests.map(raw => /^GET (\S+)/.exec(raw)[1])
const priorityHead = '<head><base href="https://ignored.example.org/"><link rel=canonical href="/elsewhere/card">' +
  '<meta name=twitter:image content="twitter.png"><meta property=og:image content="og.png"><meta property=og:image:secure_url content="secure.png">' +
  '<link rel=apple-touch-icon href="apple.png"><link rel="shortcut icon" href="shortcut.png"><link rel=icon href="icon.png"></head>'

test('preview fetches the highest priority in each slot and resolves candidates against the final page, not canonical or base', async () => {
  const f = fixture({
    '/start': Buffer.from('HTTP/1.1 302 Found\r\nLocation: /dir/page\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'),
    '/dir/page': response(priorityHead), '/dir/secure.png': pngReply(), '/dir/icon.png': pngReply(),
  })
  const result = await f.fetcher.preview('https://site.example.net/start')
  assert.deepEqual(paths(f), ['/start', '/dir/page', '/dir/secure.png', '/dir/icon.png'])
  assert.equal(result.metadata.url, 'https://site.example.net/elsewhere/card')
  assert.equal(result.media.image.status, 'ready'); assert.equal(result.media.favicon.status, 'ready')
  assert.deepEqual(result.notices, [])
})

test('preview skips unsupported candidates in priority order; only final slot failures produce a notice', async () => {
  const f = fixture({
    '/page': response(priorityHead), '/secure.png': icoReply(), '/og.png': icoReply(), '/twitter.png': pngReply(),
    '/icon.png': icoReply(), '/shortcut.png': icoReply(), '/apple.png': pngReply(),
  })
  const result = await f.fetcher.preview('https://site.example.net/page')
  assert.deepEqual(paths(f), ['/page', '/secure.png', '/og.png', '/twitter.png', '/icon.png', '/shortcut.png', '/apple.png'])
  assert.equal(result.media.image.status, 'ready'); assert.equal(result.media.favicon.status, 'ready')
  assert.deepEqual(result.notices, [])

  const partial = fixture({ '/page': response(priorityHead), '/secure.png': icoReply(), '/og.png': icoReply(),
    '/twitter.png': icoReply(), '/icon.png': pngReply() })
  const failed = await partial.fetcher.preview('https://site.example.net/page')
  assert.deepEqual(failed.media.image, { status: 'failed', code: 'unsupported_content_type' })
  assert.equal(failed.media.favicon.status, 'ready')
  assert.deepEqual(failed.notices, ['media_unavailable'])
})

test('one preview deadline spans the page and both slots, retaining an already validated image', async () => {
  let expire
  const f = fixture({
    '/page': response(priorityHead), '/secure.png': pngReply(), '/icon.png': pngReply(),
  }, {
    clock: { setTimer: fn => { expire = fn }, clearTimer() {} },
    onRequest(path) { if (path === '/icon.png') expire() },
  })
  const result = await f.fetcher.preview('https://site.example.net/page')
  assert.deepEqual(paths(f), ['/page', '/secure.png', '/icon.png'])
  assert.equal(result.media.image.status, 'ready')
  assert.deepEqual(result.media.favicon, { status: 'failed', code: 'metadata_timeout' })
  assert.ok(f.sockets.every(socket => socket.destroyed))
})

test('a malformed candidate consumes its slot budget; other slots and text-only loads remain independent', async () => {
  const html = '<head><title>Card</title><link rel=icon href="/bad.png"><link rel="shortcut icon" href="/fallback.png"><meta property=og:image content="/preview.png"></head>'
  const f = fixture({
    '/page': response(html), '/bad.png': response(Buffer.alloc(256 * 1024), 'image/png'),
    '/fallback.png': pngReply(), '/preview.png': pngReply(),
  })
  const url = 'https://site.example.net/page'
  assert.deepEqual(await f.fetcher.fetch(url), { title: 'Card', description: '', url })
  assert.deepEqual(paths(f), ['/page'])
  const result = await f.fetcher.preview(url)
  assert.equal(result.media.image.status, 'ready')
  assert.deepEqual(result.media.favicon, { status: 'failed', code: 'upstream_too_large' })
  assert.deepEqual(result.notices, ['media_unavailable'])
})

test('same-kind candidates fall back in document order before trying lower-priority kinds', async () => {
  const f = fixture({
    '/page': response('<head><link rel=apple-touch-icon href="/apple.png"><link rel=icon href="/old.ico"><link rel=icon href="/new.png"></head>'),
    '/old.ico': icoReply(), '/new.png': pngReply(), '/apple.png': pngReply(),
  })
  const result = await f.fetcher.preview('https://site.example.net/page')
  assert.deepEqual(paths(f), ['/page', '/old.ico', '/new.png'])
  assert.equal(result.media.favicon.status, 'ready')
})

test('the byte budget includes body bytes already buffered when an unsupported candidate is rejected', async () => {
  const png = Buffer.from(rasterFiles.png.base64, 'base64')
  const f = fixture({
    '/page': response('<head><link rel=icon href="/old.ico"><link rel="shortcut icon" href="/full.png"></head>'),
    '/old.ico': icoReply(), '/full.png': response(Buffer.concat([png, Buffer.alloc(256 * 1024 - png.length)]), 'image/png'),
  })
  const result = await f.fetcher.preview('https://site.example.net/page')
  assert.equal(result.media.favicon.status, 'failed')
  assert.equal(result.media.favicon.code, 'upstream_too_large')
})

test('取图仍走真实HTTP解析和逐跳公网边界，输出只有净化后数据', async () => {
  const image = rasterFiles.png
  const f = fixture({ '/picture': response(Buffer.from(image.base64, 'base64'), image.mimeType) })
  const result = await readBookmarkImage({ request: f.request, signal: new AbortController().signal, check() {} }, '/picture', 'https://site.example.net/page', 'image')
  assert.deepEqual(result, { status: 'ready', dataUrl: `data:${image.mimeType};base64,${image.base64}` })
  assert.equal(f.connects[0].host, '8.8.8.8'); assert.equal(f.connects[0].servername, 'site.example.net')
  assert.doesNotMatch(f.requests[0], /Cookie:|Authorization:|Referer:|Origin:|x-hicanvas-/i)
  assert.ok(f.sockets.every(s => s.destroyed))
})

test('SVG声明正确才净化，伪装HTML/脚本/ICO/损坏图与超限都失败且不返回原数据', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><script>alert(1)</script><rect width="20" height="20" fill="red"/></svg>'
  const cases = [
    [svg, 'image/svg+xml', true], [svg, 'image/png', false], ['<html><script>evil()</script>', 'image/png', false],
    ['<svg/>', 'text/html', false], [Buffer.from([0, 0, 1, 0]), 'image/x-icon', false],
    [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 'image/png', false],
    [Buffer.alloc(256 * 1024 + 1), 'image/png', false],
  ]
  for (const [body, type, valid] of cases) {
    const f = fixture({ '/icon': response(body, type) })
    const result = await readBookmarkImage({ request: f.request, signal: new AbortController().signal, check() {} }, '/icon', 'https://site.example.net/page', 'favicon')
    assert.equal(result.status, valid ? 'ready' : 'failed', type)
    if (valid) assert.doesNotMatch(Buffer.from(result.dataUrl.split(',')[1], 'base64').toString(), /script|alert/)
    else assert.deepEqual(Object.keys(result).sort(), ['code', 'status'])
    assert.ok(f.sockets.every(s => s.destroyed))
  }
})

test('图片自身和跳转的私网目标在发HTTP前拒绝，取消不伪装成缺图', async () => {
  for (const value of ['http://127.0.0.1/private', 'http://site.example.net/private']) {
    const f = fixture({}, { answers: () => ['8.8.8.8', '10.0.0.1'] })
    const result = await readBookmarkImage({ request: f.request, signal: new AbortController().signal, check() {} }, value, 'https://site.example.net/page', 'image')
    assert.equal(result.status, 'failed'); assert.equal(f.connects.length, 0)
  }
  const controller = new AbortController(); controller.abort()
  const f = fixture({})
  await assert.rejects(readBookmarkImage({ request: f.request, signal: controller.signal, check: () => controller.signal.throwIfAborted() }, '/picture', 'https://site.example.net/page', 'image'), { name: 'AbortError' })
  assert.equal(f.connects.length, 0)
})

test('预览图2MiB与图标256KiB各自检查边界，不能借用另一格额度', async () => {
  const png = Buffer.from(rasterFiles.png.base64, 'base64')
  for (const [key, limit] of [['image', 2 * 1024 * 1024], ['favicon', 256 * 1024]]) {
    for (const delta of [-1, 0, 1]) {
      // Valid PNG with bounded ignored trailing bytes; the native suite still
      // proves actual decoding separately, rather than treating this as pixels.
      const bytes = Buffer.concat([png, Buffer.alloc(limit + delta - png.length)])
      const f = fixture({ '/picture': response(bytes, 'image/png') })
      const result = await readBookmarkImage({ request: f.request, signal: new AbortController().signal, check() {} }, '/picture', 'https://site.example.net/page', key)
      assert.equal(result.status, delta > 0 ? 'failed' : 'ready', `${key}:${delta}`)
      if (delta > 0) assert.equal(result.code, 'upstream_too_large')
      else assert.equal(Buffer.from(result.dataUrl.split(',')[1], 'base64').length, limit + delta)
      assert.ok(f.sockets.every(socket => socket.destroyed))
    }
  }
})

test('图片跳转独立重验私网及HTTPS降级，不能从已合格网页继承授权', async () => {
  for (const location of ['https://127.0.0.1/private', 'http://site.example.net/picture']) {
    const redirect = Buffer.from(`HTTP/1.1 302 Found\r\nLocation: ${location}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)
    const f = fixture({ '/picture': redirect })
    const result = await readBookmarkImage({ request: f.request, signal: new AbortController().signal, check() {} }, '/picture', 'https://site.example.net/page', 'image')
    assert.deepEqual(result, { status: 'failed', code: 'redirect_rejected' })
    assert.equal(f.requests.length, 1); assert.equal(f.connects.length, 1)
    assert.ok(f.sockets.every(socket => socket.destroyed))
  }
})
