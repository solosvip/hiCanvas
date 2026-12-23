import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCopyImageClipboard } from '../src/new-editor/copy-image-clipboard.js'

class Item { constructor(data) { this.data = data; this.types = Object.keys(data) } async getType(type) { return this.data[type] } }
const result = (format, text = '<svg>完整内容</svg>') => ({ status: 'complete', mime: format === 'svg' ? 'image/svg+xml' : 'image/png', bytes: format === 'svg' ? new TextEncoder().encode(text) : new Uint8Array([137,80,78,71,13,10,26,10,0,1,2,255]) })

test('SVG写完整text/plain，PNG仅一个标准image/png保留完整字节且不碰对象/读端口', async () => {
  const calls = [], navigator = { clipboard: { writeText: async text => calls.push(text), write: async value => calls.push(value), read: () => assert.fail('read'), readText: () => assert.fail('readText') } }
  const port = createCopyImageClipboard({ navigator, ClipboardItem: Item })
  const svg = result('svg'), png = result('png')
  await port.write(svg, { format: 'svg' }); await port.write(png, { format: 'png' })
  assert.equal(calls[0], new TextDecoder().decode(svg.bytes)); assert.equal(calls[1].length, 1)
  assert.deepEqual(calls[1][0].types, ['image/png'])
  const blob = await calls[1][0].getType('image/png')
  assert.equal(blob.type, 'image/png'); assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), png.bytes)
})

test('按格式检查能力；取消、错误和不完整结果不重试，不静默降级格式', async () => {
  const calls = [], error = new DOMException('Denied', 'NotAllowedError')
  const port = createCopyImageClipboard({ navigator: { clipboard: { writeText: async text => { calls.push(text); throw error } } }, ClipboardItem: undefined })
  assert.equal(port.availability({ format: 'svg' }), null); assert.equal(port.availability({ format: 'png' }), 'clipboard-unavailable')
  await assert.rejects(port.write(result('svg'), { format: 'svg' }), e => e === error); assert.equal(calls.length, 1)
  await assert.rejects(port.write(result('png'), { format: 'png' }), /不能写入/); assert.equal(calls.length, 1)
  const controller = new AbortController(); controller.abort(new Error('Cancelled'))
  await assert.rejects(port.write(result('svg'), { format: 'svg', signal: controller.signal }), /Cancelled/); assert.equal(calls.length, 1)
  const broken = [{ status: 'empty' }, { ...result('svg'), bytes: new Uint8Array() }, { ...result('svg'), mime: 'text/plain' }, result('png')]
  for (const value of broken) await assert.rejects(port.write(value, { format: 'svg' }), /这一步没做成（copy-image-result）/)
  assert.equal(calls.length, 1)
})

test('适配器等待实际write履约，异步拒绝原样返回且只调用一次', async () => {
  let release, count = 0, finished = false
  const port = createCopyImageClipboard({ navigator: { clipboard: { write: () => { count++; return new Promise((_, no) => { release = no }) } } }, ClipboardItem: Item })
  const pending = port.write(result('png'), { format: 'png' }).finally(() => { finished = true })
  await Promise.resolve(); assert.equal(finished, false); assert.equal(count, 1)
  const error = new Error('Write refused'); release(error)
  await assert.rejects(pending, e => e === error); assert.equal(finished, true); assert.equal(count, 1)
})

test('画图比人按键后许写的那一会儿还久：写剪贴板交给 asPressed 去做，结果和拒绝照旧（#835）', async () => {
  const calls = [], write = async () => { calls.push('png'); throw new Error('Write refused') }
  const navigator = { clipboard: { writeText: async () => calls.push('svg'), write } }
  const asPressed = async act => { calls.push('pressed'); return act() }
  const port = createCopyImageClipboard({ navigator, ClipboardItem: Item, asPressed })
  await port.write(result('svg'), { format: 'svg' })
  await assert.rejects(port.write(result('png'), { format: 'png' }), /Write refused/)
  assert.deepEqual(calls, ['pressed', 'svg', 'pressed', 'png'])
})
