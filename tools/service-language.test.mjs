import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from '../server/test-helpers.mjs'
import { serverText } from '../server/text.mjs'
import { serverTextEn } from '../server/text-en.mjs'
import { askServiceIn, serviceLanguageHeader } from '../src/service-language.js'
import { serviceJson } from '../src/local-service.js'
import { createCanvasChannel } from '../src/new-editor/channel.js'
import { createMediaUploadAttempt } from '../src/new-editor/media-upload-attempt.js'
import { describe } from '../src/app-language.js'

// #544: the page asks the local service in its 界面语言 only once the new editor says one; then
// every request to it carries the language, and the service's refusals reach the toasts in it.

test('页面没说语言时请求不带语言；新编辑器说了以后，宿主、通道和上传的请求都带上', async t => {
  t.after(() => askServiceIn(null))
  const sent = []
  t.mock.method(globalThis, 'fetch', async (address, init) => {
    sent.push(new Headers(init.headers).get('x-hicanvas-language'))
    return Response.json({ ok: true })
  })
  askServiceIn(null)
  await serviceJson('/api/conversations')
  assert.deepEqual(serviceLanguageHeader(), {})
  askServiceIn('en')
  await serviceJson('/api/conversations')
  await createCanvasChannel({ url: path => `http://127.0.0.1${path}`, board: () => 'legacy' }).read()
  await createMediaUploadAttempt({ metadata: { conversationId: 'legacy' }, fileCount: 1 }).request({ purpose: 'file-import-prepare' })
  askServiceIn('zh-cn')
  await serviceJson('/api/conversations')
  askServiceIn('fr')
  await serviceJson('/api/conversations')
  assert.deepEqual(sent, [null, 'en', 'en', 'en', 'zh-cn', null])
})

test('新编辑器在英文下碰到本机服务拒绝：提示条说的是英文；中文下一字不差', async t => {
  t.after(() => askServiceIn(null))
  const { workspace, base } = await fixture(t), { id } = await workspace.open()
  const channel = createCanvasChannel({ url: path => `${base}${path}?conversation=${id}`, onDeleted() {} })
  const stale = { expectedRevision: 'stale', commands: [], actor: 'ui:synthetic-language' }
  askServiceIn('en')
  const refused = await channel.commit(stale).catch(error => error)
  assert.deepEqual([refused.code, refused.status, describe(refused, 'en')], ['conflict', 409, serverTextEn.boards.changed])
  const renamed = await serviceJson(`${base}/api/conversations/${id}`, 'PUT', { title: ' ' }).catch(error => error)
  assert.deepEqual([renamed.status, describe(renamed, 'en')], [400, serverTextEn.boards.nameLength])
  askServiceIn('zh-cn')
  const chinese = await channel.commit(stale).catch(error => error)
  assert.equal(describe(chinese, 'zh-cn'), serverText.boards.changed)
})
