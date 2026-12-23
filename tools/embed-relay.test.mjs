import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { embedRelayPlayer, embedRelayUrl } from '../content-channel/index.js'
import { resolveEmbedUrl } from '../model/index.js'
import { embedRelayFrame } from '../renderer/content-host.js'
import { createContentHost } from '../server/content-host.mjs'

// Some YouTube videos refuse a page at an IP address, as the canvas's is (#781): their frame shows a page of
// the content host's own, at a localhost name, which frames the player. That the player is then told it is
// shown there is checked in a real browser (renderer-preview/gallery-smoke.mjs, the external gallery).

test('YouTube 的播放器地址换成内容宿主上的中间页，开始时间等参数照带；别家一律不换（#781）', () => {
  for (const [address, path] of [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42', '/youtube/dQw4w9WgXcQ?start=42'],
    ['https://youtu.be/aqz-KE-bpKQ', '/youtube/aqz-KE-bpKQ'],
    ['https://www.youtube.com/embed/videoseries?list=PL_a-1&rel=0', '/youtube/videoseries?list=PL_a-1&rel=0'],
  ]) {
    const player = resolveEmbedUrl(address).src
    assert.equal(embedRelayUrl(player, 5000), `http://embed.localhost:5000${path}`, address)
    assert.equal(embedRelayPlayer(path), player, '中间页框的就是原来那个播放器地址')
  }
  for (const other of [
    'https://player.vimeo.com/video/1', 'https://open.spotify.com/embed/album/4aawyAB9vmqN3uQ7FjRGTy',
    'https://www.google.com/maps/embed?pb=1', 'https://www.youtube-nocookie.com/embed/x', 'https://www.youtube.com.evil.invalid/embed/x',
    'https://www.youtube.com/watch?v=x', 'https://www.youtube.com/embed/a/b', 'http://www.youtube.com/embed/x',
  ]) assert.equal(embedRelayUrl(other, 5000), null, other)
})

function ask(port, path, { host = `embed.localhost:${port}`, method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname: '127.0.0.1', port, path, method, headers: { host } }, response => {
      const parts = []
      response.on('data', part => parts.push(part))
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(parts).toString() }))
    })
    request.on('error', reject)
    request.end()
  })
}

test('中间页只认写死的格式：框的只能是 YouTube 播放器，没有脚本，别的一律不给（#781）', async t => {
  const content = createContentHost()
  t.after(() => content.close())
  const { port } = await content.info()

  const page = await ask(port, '/youtube/abc_-1?start=3&rel=0')
  assert.equal(page.status, 200)
  assert.match(page.headers['content-type'], /^text\/html/)
  assert.equal(page.headers['referrer-policy'], 'strict-origin-when-cross-origin', '播放器没拿到来源就不放')
  assert.match(page.headers['content-security-policy'], /^default-src 'none';/)
  assert.match(page.headers['content-security-policy'], /frame-ancestors http:\/\/127\.0\.0\.1:\* http:\/\/localhost:\*$/)
  assert.deepEqual(page.text.match(/<iframe[^>]*>/g).map(frame => frame.match(/src="([^"]*)"/)[1]), ['https://www.youtube.com/embed/abc_-1?start=3&#38;rel=0'])
  assert.doesNotMatch(page.text, /<script/i)

  const hostile = await ask(port, '/youtube/abc?"><script>alert(1)</script>')
  assert.doesNotMatch(hostile.text, /<script/i, '参数只能留在地址里')
  assert.equal(hostile.text.match(/<iframe/g).length, 1)

  for (const path of ['/', '/youtube/', '/youtube/a/b', '/youtube/a%2fb', '/youtube/..', '/vimeo/1', '/api/canvas', '/https://example.invalid']) {
    assert.equal((await ask(port, path)).status, 404, path)
  }
  assert.equal((await ask(port, '/youtube/abc', { method: 'POST' })).status, 405)
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `other.localhost:${port}`, 'embed.localhost:1']) {
    assert.equal((await ask(port, '/youtube/abc', { host })).status, 403, host)
  }
})

test('框要显示的地址每次向当前的内容宿主现问；问不到就照原来直接框播放器（#781）', async () => {
  const player = 'https://www.youtube.com/embed/abc'
  let port = 1111
  const fetcher = async url => { assert.equal(url, '/api/health'); return Response.json({ contentHost: { port } }) }
  assert.equal(await embedRelayFrame(player, { fetcher }), 'http://embed.localhost:1111/youtube/abc')
  port = 2222
  assert.equal(await embedRelayFrame(player, { fetcher }), 'http://embed.localhost:2222/youtube/abc', '服务重启后端口换了')
  for (const broken of [async () => new Response('', { status: 503 }), async () => Response.json({}), async () => { throw new TypeError('fetch failed') }]) {
    assert.equal(await embedRelayFrame(player, { fetcher: broken }), player)
  }
})
