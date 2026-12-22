import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { readdirSync, readFileSync } from 'node:fs'
import { createContentHost } from './content-host.mjs'
import { isolatedContentSandbox } from '../content-channel/index.js'
import { serverTextEn } from './text-en.mjs'
import { hasChinese } from '../tools/check-language.mjs'

const parentOrigin = 'http://127.0.0.1:43396'
const request = (url, options = {}) => new Promise((resolve, reject) => {
  const parsed = new URL(url)
  const req = http.request({ hostname: '127.0.0.1', port: parsed.port, path: parsed.pathname, headers: { host: parsed.host }, ...options }, res => {
    const parts = []
    res.on('data', part => parts.push(part))
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString() }))
  })
  req.once('error', reject); req.end()
})

test('Gist 只发布服务端固定包装，不经过素材准备或授予内容通道', async t => {
  const host = createContentHost({ prepare() { throw new Error('Gist 不应进入素材准备器') } })
  t.after(() => host.close())
  const instance = await host.registerGist({ gistId: 'ABC012', parentOrigin })
  assert.match(instance.url, /^http:\/\/[a-f0-9]{48}\.localhost:\d+\/gist.html$/)
  const page = await request(instance.url)
  assert.equal(page.status, 200)
  assert.match(page.text, /src="https:\/\/gist.github.com\/abc012.js"/)
  assert.doesNotMatch(page.text, /hicanvas-channel|edit-source|MessageChannel|postMessage/)
  assert.match(page.headers['content-security-policy'], /^sandbox allow-scripts allow-same-origin;/)
  assert.match(page.headers['content-security-policy'], /script-src 'sha256-[A-Za-z\d+/=]+' https:\/\/gist.github.com\/abc012.js;/)
  assert.match(page.headers['content-security-policy'], /frame-ancestors http:\/\/127.0.0.1:43396$/)
  for (const path of ['/.hicanvas-channel/' + instance.id + '/bootstrap.js', '/.hicanvas-channel/' + instance.id + '/edit-source.txt', '/api/canvas', '/other.html']) {
    assert.equal((await request(new URL(path, instance.url))).status, 404, path)
  }
})

test('Gist响应只授权固定bootstrap、本ID脚本、官方CSS及data图片，其他能力为空', async t => {
  const host = createContentHost(); t.after(() => host.close())
  const instance = await host.registerGist({ gistId: 'abc012', parentOrigin }), page = await request(instance.url)
  const bootstrap = page.text.match(/<script>([^]*?)<\/script>/)[1]
  const hash = createHash('sha256').update(bootstrap).digest('base64')
  assert.equal(page.headers['content-security-policy'], `sandbox allow-scripts allow-same-origin; default-src 'none'; script-src 'sha256-${hash}' https://gist.github.com/abc012.js; script-src-attr 'none'; style-src 'unsafe-inline' https://github.githubassets.com/assets/; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; font-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors http://127.0.0.1:43396`)
  assert.equal(page.headers['referrer-policy'], 'no-referrer')
  assert.equal(page.headers['x-content-type-options'], 'nosniff')
  assert.equal(page.headers['cache-control'], 'no-store')
  const options = { port: Number(new URL(instance.url).port), parentOrigin, kind: 'gist' }
  assert.equal(isolatedContentSandbox(instance.url, options), 'allow-scripts allow-same-origin')
  for (const url of [parentOrigin, 'https://example.invalid', instance.url.replace('.localhost', '.localhost.evil.invalid')]) assert.throws(() => isolatedContentSandbox(url, options))
  assert.throws(() => isolatedContentSandbox(instance.url, { ...options, kind: 'unknown' }))
  assert.equal((await request(instance.url, { method: 'HEAD' })).text, '')
  assert.equal((await request(instance.url, { method: 'POST' })).status, 405)
})

test('已发布包装在主脚本成功后仍报告迟到CSS错误和未知依赖的CSP拒绝', async t => {
  const host = createContentHost(); t.after(() => host.close())
  const page = await request((await host.registerGist({ gistId: 'abc012', parentOrigin })).url)
  const bootstrap = page.text.match(/<script>([^]*?)<\/script>/)[1]
  for (const signal of ['stylesheet', 'script', 'policy']) {
    const listeners = new Map(), nodes = new Map()
    const makeNode = () => ({ id: 'hicanvas-gist-status', textContent: 'loading', setAttribute() {}, remove() { nodes.delete(this.id) } })
    nodes.set('hicanvas-gist-status', makeNode())
    const document = { getElementById: id => nodes.get(id), createElement: makeNode, body: { prepend: node => nodes.set(node.id, node) }, addEventListener: (type, handler) => listeners.set('document-' + type, handler) }
    runInNewContext(bootstrap, { document, addEventListener: (type, handler) => listeners.set(type, handler) })
    assert.equal(typeof listeners.get('document-load'), 'function', '资源load不传播至Window，必须在Document捕获')
    listeners.get('document-load')({ target: { hasAttribute: name => name === 'data-hicanvas-gist', tagName: 'SCRIPT' } })
    assert.equal(nodes.size, 0, '主脚本加载成功应移除加载提示')
    if (signal === 'policy') listeners.get('securitypolicyviolation')?.({ effectiveDirective: 'style-src-elem', blockedURI: 'https://unknown.invalid/style.css' })
    else listeners.get('document-error')({ target: { tagName: signal === 'stylesheet' ? 'LINK' : 'SCRIPT', hasAttribute: () => false } })
    assert.equal(nodes.get('hicanvas-gist-status')?.textContent, 'Gist 内容加载失败。', signal)
  }
})

test('Gist 页按登记时的界面语言说：英文的加载字和失败字是英文，安全策略的哈希对得上英文的启动代码（#571）', async t => {
  const host = createContentHost(); t.after(() => host.close())
  const said = {}
  for (const language of ['en', 'zh-cn', undefined]) {
    const page = await request((await host.registerGist({ gistId: 'abc012', parentOrigin, language })).url)
    const bootstrap = page.text.match(/<script>([^]*?)<\/script>/)[1]
    assert.match(page.headers['content-security-policy'], new RegExp(`script-src 'sha256-${createHash('sha256').update(bootstrap).digest('base64')
      .replace(/[+/]/g, '\\$&')}' `), String(language))
    said[language] = [page.text.match(/<html lang="([^"]+)">/)[1], page.text.match(/role="status">([^<]+)</)[1], bootstrap.match(/textContent=("[^"]+")/)[1]]
  }
  assert.deepEqual(said.en, ['en', serverTextEn.content.gistLoading, JSON.stringify(serverTextEn.content.gistFailed)])
  assert.deepEqual(said['zh-cn'], ['zh-CN', 'Gist 内容加载中。', JSON.stringify('Gist 内容加载失败。')])
  assert.deepEqual(said.undefined, said['zh-cn'], '没说语言（旧版）照旧中文')
  assert.ok(!hasChinese(said.en.join('')), said.en.join(' '))
})

test('Gist直接发布也拒绝坏ID、父来源和调用方附带的资源/策略', async t => {
  const host = createContentHost(); t.after(() => host.close())
  for (const gistId of [null, '', 'https://gist.github.com/abc', 'ab.js', '<script>', '../abc', 'a'.repeat(65), 'ab\n']) await assert.rejects(host.registerGist({ gistId, parentOrigin }), e => e.status === 400)
  for (const key of ['html', 'scriptUrl', 'csp', 'sandbox', 'sourceUrl', 'conversationId']) await assert.rejects(host.registerGist({ gistId: 'abc012', parentOrigin, [key]: 'forged' }), e => e.status === 400)
  for (const value of [null, [], 'abc012']) await assert.rejects(host.registerGist(value), e => e.status === 400)
  for (const origin of ['https://evil.invalid', 'http://attacker.localhost:1', parentOrigin + '/path', undefined]) await assert.rejects(host.registerGist({ gistId: 'abc012', parentOrigin: origin }), e => e.status === 403)
})

test('两类发布共用配额和租约，撤销/到期/关闭后Gist不可复活', async t => {
  let now = 100
  const host = createContentHost({ now: () => now, ttl: 100, maxInstances: 1 }); t.after(() => host.close())
  const gist = await host.registerGist({ gistId: 'abc012', parentOrigin })
  await assert.rejects(host.register({ html: 'blocked', parentOrigin }), e => e.status === 413)
  assert.throws(() => host.revoke(gist.id, 'wrong'), e => e.status === 403)
  now = 150; assert.equal(host.renew(gist.id, gist.revokeToken).expiresAt, 250)
  now = 201; assert.equal((await request(gist.url)).status, 200)
  now = 251; assert.equal((await request(gist.url)).status, 403)
  assert.throws(() => host.renew(gist.id, gist.revokeToken), e => e.status === 403)
  const generated = await host.register({ html: 'generated', parentOrigin })
  await assert.rejects(host.registerGist({ gistId: 'def012', parentOrigin }), e => e.status === 413)
  host.revoke(generated.id, generated.revokeToken)
  const second = await host.registerGist({ gistId: 'def012', parentOrigin })
  assert.notEqual(new URL(gist.url).hostname, new URL(second.url).hostname)
  host.revoke(second.id, second.revokeToken)
  assert.equal((await request(second.url)).status, 403)
  await host.close()
  await assert.rejects(host.registerGist({ gistId: 'abc012', parentOrigin }), e => e.status === 503)
})

test('Gist固定包装计入同一字节预算，繁忙和并发登记不能突破配额', async t => {
  const tiny = createContentHost({ maxHtmlBytes: 1 }), bytes = createContentHost({ maxTotalBytes: 1 })
  const count = createContentHost({ maxInstances: 1 })
  for (const host of [tiny, bytes, count]) t.after(() => host.close())
  for (const host of [tiny, bytes]) await assert.rejects(host.registerGist({ gistId: 'abc012', parentOrigin }), e => e.status === 413)
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => count.registerGist({ gistId: 'abc012', parentOrigin })))
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(results.filter(result => result.status === 'rejected' && result.reason.status === 429).length, 2)
  assert.equal(results.filter(result => result.status === 'rejected' && result.reason.status === 413).length, 3)
})

test('假 Gist 脚本和样式只应答登记过的那几个地址：网址、请求方式、资源类型有一样不对就不给', async () => {
  const { GIST_FIXTURE_IDS, createGistFixtures } = await import('../tools/renderer-preview/gist-fixtures.mjs')
  const fixtures = createGistFixtures()
  const known = { url: `https://gist.github.com/${GIST_FIXTURE_IDS[0]}.js`, resourceType: 'script', method: 'GET' }
  assert.match(fixtures.serve(known).body, /HICANVAS_GIST_FIXTURE/)
  const extras = [
    { url: 'https://unlisted.invalid/a.js' }, { url: 'https://gist.github.com/other.js' },
    { url: known.url + '?file=a' }, { url: known.url + '/other' }, { url: known.url + '#hash' },
    { resourceType: 'document' }, { resourceType: 'xhr' }, { resourceType: 'image' }, { method: 'POST' },
  ]
  for (const extra of extras) assert.equal(fixtures.serve({ ...known, ...extra }), null, JSON.stringify(extra))
  assert.equal(fixtures.audit.fulfilled.length, 1)
  assert.equal(fixtures.audit.denied.length, extras.length)
})

test('假应答只由嵌入检查装；不在名单上的请求交回窗口自己的放行名单去拒绝', async () => {
  const { GIST_FIXTURE_IDS, createGistFixtures, routeGistFixtures } = await import('../tools/renderer-preview/gist-fixtures.mjs')
  let match, handle
  await routeGistFixtures({ route: async (matches, handler) => { match = matches; handle = handler } }, createGistFixtures())
  assert.equal(match(new URL('https://unlisted.invalid/a.js')), false)
  const ask = async url => {
    const done = []
    await handle({
      request: () => ({ url: () => url, method: () => 'GET', resourceType: () => 'script' }),
      fulfill: async response => done.push(response.status),
      fallback: async () => done.push('fallback'),
    })
    return done
  }
  assert.deepEqual(await ask(`https://gist.github.com/${GIST_FIXTURE_IDS[0]}.js`), [200])
  assert.deepEqual(await ask('https://gist.github.com/other.js'), ['fallback'])
  const folder = new URL('../tools/renderer-preview/', import.meta.url)
  const installers = readdirSync(folder).filter(name => name.endsWith('.mjs') && name !== 'gist-fixtures.mjs'
    && readFileSync(new URL(name, folder), 'utf8').includes('routeGistFixtures'))
  assert.deepEqual(installers.sort(), ['embeds-smoke.mjs', 'gist-security-smoke.mjs'])
})

test('Gist专项Node出站桩只让自有回环请求通过，连接前拒绝其他地址/端口/路径，结束后恢复', async () => {
  const { installGistNodeBoundary } = await import('../tools/renderer-preview/gist-fixtures.mjs')
  const original = net.Socket.prototype.connect
  const server = http.createServer((_request, response) => response.end('owned-loopback'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const boundary = installGistNodeBoundary([base])
  try {
    assert.equal(await (await fetch(base)).text(), 'owned-loopback')
    for (const options of [{ host: 'gist-tests.invalid', port: 443 }, { host: '127.0.0.1', port: 1 }, { path: '/must-not-open' }]) assert.throws(() => new net.Socket().connect(options), /Node outbound denied/)
    assert.equal(boundary.denied.length, 3)
  } finally { boundary.dispose(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
  assert.equal(net.Socket.prototype.connect, original)
  assert.throws(() => installGistNodeBoundary(['https://gist-tests.invalid']), /owned loopback/)
  assert.equal(net.Socket.prototype.connect, original)
})

test('Gist预期拒绝不掩盖含frame、CSP或ERR字样的真实浏览器异常：只认 WebKit 拒绝这些攻击时的原话', async () => {
  const { isExpectedGistConsoleError } = await import('../tools/renderer-preview/gist-fixtures.mjs')
  for (const message of ['Uncaught ReferenceError: frame is not defined', 'Uncaught TypeError: Content Security Policy probe failed',
    'Uncaught Error: ERR_FAILED', 'frame disappeared', 'unexpected failure']) assert.equal(isExpectedGistConsoleError(message), false, message)
  const gist = `http: /${'a'.repeat(48)}.localhost:4100`
  const frame = (from, to) => `Uncaught Blocked a frame with origin "${from}" from accessing a frame with origin "${to}". ` +
    'Protocols, domains, and ports must match.'
  const fetching = path => `Uncaught Fetch API cannot load http: /127.0.0.1:43400${path} due to access control checks.`
  for (const message of [
    frame(gist, 'http://127.0.0.1:43400'),
    "Uncaught Unsafe JavaScript attempt to initiate navigation for frame with URL 'http: /127.0.0.1:43400/?embedCase=gist' from frame with URL " +
      `'http://${'a'.repeat(48)}.localhost:4100/gist.html'. The frame attempting navigation of the top-level window is sandboxed, ` +
      "but the 'allow-top-navigation' flag is not set.\n",
    'Refused to load https://gist-tests.invalid/x.js because it does not appear in the script-src directive of the Content Security Policy.',
    "Blocked opening 'https://gist-tests.invalid/popup' in a new window because the request was made in a sandboxed frame.",
    'Not allowed to download due to sandboxing',
    `Origin http://${'a'.repeat(48)}.localhost:4100 is not allowed by Access-Control-Allow-Origin. Status code: 403`,
    'Preflight response is not successful. Status code: 403',
    fetching('/api/content-host/instances?__gist_probe=second-gate-POST'),
  ]) assert.equal(isExpectedGistConsoleError(message), true, message)
  for (const message of [
    frame('http://127.0.0.1:43400', gist),
    'Uncaught Error: Blocked a frame',
    'Uncaught Error: Refused to connect because it violates the Content Security Policy.',
    'Refused to load for no reason given',
    'Preflight response is not successful. Status code: 200',
    fetching('/api/canvas'),
  ]) assert.equal(isExpectedGistConsoleError(message), false, message)
})
