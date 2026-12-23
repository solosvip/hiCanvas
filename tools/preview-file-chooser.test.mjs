import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { chooserOpenedBy } from './renderer-preview/file-chooser.mjs'

const opens = debug => () => debug.emit('message', {}, 'Page.fileChooserOpened', { backendNodeId: 7 })

test('预览页检查：点了打开选文件窗口，拿到它的输入框，监听收掉', async () => {
  const debug = new EventEmitter()
  debug.on('message', () => {})
  assert.equal(await chooserOpenedBy(debug, opens(debug), { what: '点「替换视频」' }), 7)
  assert.equal(debug.listenerCount('message'), 1)
})

test('预览页检查：窗口一直不来，到时限就红并说清点的是什么、按钮什么样（#840）', async () => {
  const debug = new EventEmitter()
  // A press on a button that is shut: nothing opens.
  const act = async () => {}
  await assert.rejects(chooserOpenedBy(debug, act, { what: '点「替换视频」', limit: 30, seen: async () => '按钮置灰' }),
    /点「替换视频」：等了 0\.03 秒没打开选文件窗口。按钮置灰/)
  assert.equal(debug.listenerCount('message'), 0)
})
