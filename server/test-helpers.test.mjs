import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { fixture } from './test-helpers.mjs'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='

// A job reads as finished before its last save and canvas write are done; the folder
// was then removed under them and the test failed on ENOTEMPTY now and then (#354).
test('隔离测试服务收尾时先等生图任务写完，再删临时目录', async t => {
  const teardown = []
  const { api, root, workspace } = await fixture({ after: hook => teardown.push(hook) })
  let release, called
  const reached = new Promise(resolve => { called = resolve })
  const provider = createServer(async (req, res) => {
    for await (const _ of req) {}
    called(); await new Promise(resolve => { release = resolve })
    res.end(JSON.stringify({ data: [{ b64_json: png }] }))
  })
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => provider.close(resolve)))
  await api('/api/image-models', 'POST', { name: '模拟服务', protocol: 'openai-images', baseUrl: `http://127.0.0.1:${provider.address().port}`, model: 'custom-image', apiKey: '' })
  const { id } = await workspace.open()
  const { revision } = (await api(`/api/canvas?conversation=${id}`)).body
  assert.equal((await api(`/api/images/jobs?conversation=${id}`, 'POST', { expectedRevision: revision, requests: [{ prompt: '生成' }] })).status, 202)
  await reached
  const closing = Promise.all(teardown.map(hook => hook()))
  const early = await Promise.race([closing.then(() => '已经删了'), new Promise(resolve => setTimeout(resolve, 200, '还在等任务'))])
  release()
  await closing
  assert.equal(early, '还在等任务')
  assert.equal(existsSync(root), false)
})
