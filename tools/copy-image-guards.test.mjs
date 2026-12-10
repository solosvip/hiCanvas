import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedRequest, holdClipboardKeys, lockFunctions, refuses } from './renderer-preview/copy-image-smoke.mjs'

// The guards both engines' copy-image preparations share (#622).
test('图片复制检查的页面只许到本机预览自己的端口（127.0.0.1 或 localhost）和 data、blob、about', () => {
  const allowed = ['http://127.0.0.1:43397/__export_guard', 'http://localhost:43397/a', 'ws://127.0.0.1:43397/ws', 'data:text/plain,x']
  for (const url of [...allowed, 'blob:http://127.0.0.1:43397/1', 'about:blank']) {
    assert.equal(allowedRequest(url, '43397'), true, url)
  }
  for (const url of ['http://127.0.0.1:43398/a', 'https://127.0.0.1:43397/a', 'http://copy-denied.invalid/', 'file:///etc/hosts', 'not a url']) {
    assert.equal(allowedRequest(url, '43397'), false, url)
  }
})

test('⌘C、⌘X、⌘V（别的系统是 Control）进不了页面；⇧⌘C 是复制成图片的快捷键，照进；⌥⇧⌘C 不进', () => {
  const held = input => {
    let stopped = false
    holdClipboardKeys({ preventDefault() { stopped = true } }, { shift: false, alt: false, ...input })
    return stopped
  }
  for (const key of ['c', 'C', 'x', 'v']) {
    assert.equal(held({ key, meta: true }), true, key)
    assert.equal(held({ key, control: true }), true, key)
  }
  assert.equal(held({ key: 'C', meta: true, shift: true }), false)
  assert.equal(held({ key: 'c', control: true, shift: true }), false)
  assert.equal(held({ key: 'C', meta: true, shift: true, alt: true }), true)
  assert.equal(held({ key: 'c' }), false)
  assert.equal(held({ key: 'p', meta: true }), false)
})

test('锁住的函数一调就记下并拒绝；refuses 要它正好拒绝一次，证据记下、记录退回', () => {
  const blocked = [], proof = [], denied = name => { blocked.push(name); throw new Error(`COPY_IMAGE_DENIED:${name}`) }
  const target = { readText() { assert.fail('原来的不许调') }, other: 1 }
  lockFunctions(target, 'clipboard', denied, ['readText'])
  assert.throws(() => { target.readText = () => {} }, TypeError)
  refuses('native-clipboard', () => target.readText(), { blocked, proof })
  assert.deepEqual([blocked, proof], [[], [{ label: 'native-clipboard', denied: 'clipboard.readText' }]])
  assert.throws(() => refuses('untouched', () => {}, { blocked, proof }), /untouched did not reach a deny stub/)
  assert.throws(() => refuses('wrong', () => { throw new Error('other') }, { blocked, proof }), /wrong/)
})
