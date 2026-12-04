import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { previewTransport } from './renderer-preview/transport.js'

// The preview page's HTTP transport passes the service's own reasons on, as the product channel does.
test('预览页的通道：没东西可撤销照服务端的标记报，别的 409 算冲突（#415）', async t => {
  const real = globalThis.fetch
  t.after(() => { globalThis.fetch = real })
  const replies = [
    [409, { error: '无法撤销：该操作者没有可撤销的事务。', code: 'history-empty' }],
    [409, { error: '无法撤销：记录 shape:a 在事务后被修改或删除。', code: 'conflict' }],
    [409, { error: '版本已改变' }],
    [400, { error: '幻灯片排版已锁定', code: 'slides-layout-locked' }],
    [400, { error: '命令无效', code: 'invalid-input' }],
  ]
  const transport = previewTransport('board')
  const codes = []
  for (const [status, body] of replies) {
    globalThis.fetch = async () => new Response(JSON.stringify(body), { status })
    await transport.undo({ expectedRevision: '1', actor: 'ui:x' }).catch(error => codes.push(error.code))
  }
  assert.deepEqual(codes, ['history-empty', 'conflict', 'conflict', 'slides-layout-locked', 'transport'])
})
