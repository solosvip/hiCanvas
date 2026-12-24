import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createConversations } from '../server/conversations.mjs'
import { startAppPage } from './page-server.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

test('检查打开的应用：页面打好了包，接口照常答，别的文件按原样给；项目外的、没有的和要写的都不给（#883）', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'page-server-'))
  const data = { workspace: createConversations(join(folder, 'canvas')), settingsDir: join(folder, 'settings') }
  const app = await startAppPage({ root, data })
  try {
    const ask = (path, options) => fetch(`${app.url}${path}`, options)
    const page = await (await ask('/?conversation=a')).text(), [, script] = /<script type="module" src="([^"]+)"/.exec(page)
    assert.match(await (await ask(script)).text(), /\/@bundle\//)
    const health = await (await ask('/api/health')).json()
    assert.ok(health.contentHost.port > 0)
    const icon = await ask('/brand/favicon.svg')
    assert.deepEqual([icon.status, icon.headers.get('content-type')], [200, 'image/svg+xml'])
    const font = await ask('/renderer/fonts/files/ibm-plex-sans/IBMPlexSans-Bold.woff2')
    assert.deepEqual([font.status, font.headers.get('content-type')], [200, 'font/woff2'])
    for (const [path, options] of [['/brand/none.svg'], ['/%2e%2e%2f%2e%2e%2fetc/hosts'], ['/brand'], ['/brand/favicon.svg', { method: 'POST' }]]) {
      assert.equal((await ask(path, options)).status, 404, path)
    }
  } finally {
    await app.close()
    await rm(folder, { recursive: true, force: true })
  }
})

test('检查要服务慢一拍或存不进时，先问它：它答了就不往下走，不管的照旧到接口，过一会儿再放行也行（#884）', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'page-server-first-')), asked = []
  const data = { workspace: createConversations(join(folder, 'canvas')), settingsDir: join(folder, 'settings') }
  const first = (request, response, next) => {
    asked.push(request.url)
    if (request.url.startsWith('/api/canvas')) return response.writeHead(500).end('存不进')
    if (request.url === '/api/health') return setTimeout(next, 50)
    return next()
  }
  const app = await startAppPage({ root, data, first })
  try {
    const refused = await fetch(`${app.url}/api/canvas?conversation=a`)
    assert.deepEqual([refused.status, await refused.text()], [500, '存不进'])
    assert.ok((await (await fetch(`${app.url}/api/health`)).json()).contentHost.port > 0)
    assert.equal((await fetch(`${app.url}/brand/favicon.svg`)).status, 200)
    assert.deepEqual(asked, ['/api/canvas?conversation=a', '/api/health', '/brand/favicon.svg'])
  } finally {
    await app.close()
    await rm(folder, { recursive: true, force: true })
  }
})
