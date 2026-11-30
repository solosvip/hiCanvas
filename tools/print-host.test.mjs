import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createBrowserPrint } from './renderer-preview/print-host.js'

// Only the few DOM members the host port uses. Real layout, sandbox and paging
// are covered by print-check.mjs in an offscreen Electron window.
function world({ decode = async () => {}, load = true } = {}) {
  const log = [], frames = [], urls = new Map(); let next = 0
  const element = tag => {
    const attributes = {}, listeners = new Map()
    return { tag, attributes, style: {}, children: [], parent: null,
      setAttribute(name, value) { attributes[name] = String(value) },
      append(child) { child.parent = this; this.children.push(child) },
      addEventListener(type, listener) { listeners.set(type, [...listeners.get(type) || [], listener]) },
      removeEventListener(type, listener) { listeners.set(type, (listeners.get(type) || []).filter(value => value !== listener)) },
      emit(type) { for (const listener of listeners.get(type) || []) listener({ type }) },
      remove() { this.parent && (this.parent.children = this.parent.children.filter(child => child !== this)); this.parent = null } }
  }
  const body = element('body')
  body.append = child => {
    child.parent = body; body.children.push(child); log.push('append')
    const main = element('main'), inner = { title: '', querySelector: selector => selector === 'main' ? main : null, createElement: tag => Object.assign(element(tag), tag === 'img' && { decode }) }
    child.contentDocument = inner; child.contentWindow = Object.assign(element('window'), { print: () => log.push('print') }); frames.push({ frame: child, main, inner })
    if (load) queueMicrotask(() => child.emit('load'))
  }
  const document = { title: '合成画板', body, createElement: element, defaultView: {
    Blob, URL: { createObjectURL: blob => { const url = `blob:synthetic-${++next}`; urls.set(url, blob); return url }, revokeObjectURL: url => { urls.delete(url); log.push('revoke') } } } }
  return { document, body, frames, log, urls }
}
const result = (extra = {}) => ({ status: 'complete', mime: 'image/svg+xml', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), width: 224, height: 164, ...extra })

test('同一份SVG放进独立隐藏页打印：无脚本、保留画面比例、带画板标题；afterprint后清干净', async () => {
  const w = world(), port = createBrowserPrint({ document: w.document }), value = result()
  let atPrint
  const run = createBrowserPrint({ document: w.document, invoke: frame => { atPrint = { title: frame.contentDocument.title, images: w.frames[0].main.children.map(img => ({ src: img.src, width: img.width, height: img.height })), bytes: [...w.urls.values()][0] } } })
  await run.print(value)
  const { frame } = w.frames[0]
  assert.equal(frame.attributes.sandbox, 'allow-same-origin allow-modals')
  assert.equal(frame.attributes['aria-hidden'], 'true'); assert.equal(frame.tabIndex, -1)
  assert.match(frame.srcdoc, /default-src 'none'; img-src blob:/); assert.doesNotMatch(frame.srcdoc, /<script|合成画板/)
  assert.equal(atPrint.title, '合成画板')
  assert.deepEqual(atPrint.images, [{ src: 'blob:synthetic-1', width: 224, height: 164 }])
  assert.equal(atPrint.bytes.type, 'image/svg+xml'); assert.deepEqual(new Uint8Array(await atPrint.bytes.arrayBuffer()), value.bytes)
  assert.equal(w.body.children.length, 1)
  frame.contentWindow.emit('afterprint')
  assert.equal(w.body.children.length, 0); assert.equal(w.urls.size, 0)
  await port.print(value); assert.equal(w.log.filter(row => row === 'print').length, 1)
})

test('系统没有通知打印结束时，下一次打印或销毁负责清理，不积累隐藏页', async () => {
  const w = world(), port = createBrowserPrint({ document: w.document })
  await port.print(result()); await port.print(result())
  assert.equal(w.body.children.length, 1); assert.equal(w.urls.size, 1)
  assert.equal(w.log.filter(row => row === 'print').length, 2)
  w.frames[0].frame.contentWindow.emit('afterprint')
  assert.equal(w.body.children.length, 1, '迟到的上一次通知不能清掉正在打印的画面')
  port.dispose(); port.dispose()
  assert.equal(w.body.children.length, 0); assert.equal(w.urls.size, 0)
  await assert.rejects(port.print(result()), /已关闭/)
})

test('不完整的画面、不是SVG、尺寸无效都拒绝，一次打印也不发', async () => {
  const w = world(), port = createBrowserPrint({ document: w.document })
  for (const value of [undefined, { status: 'empty' }, result({ bytes: new Uint8Array() }), result({ mime: 'image/png' }), result({ width: 0 }), result({ height: NaN })]) await assert.rejects(port.print(value), /不完整/)
  assert.deepEqual(w.log, [])
})

test('画面读不出来、等待超时、准备期间取消：不打印，隐藏页和临时地址都清掉', async t => {
  await t.test('读不出来', async () => {
    const w = world({ decode: async () => { throw new Error('合成解码失败') } })
    await assert.rejects(createBrowserPrint({ document: w.document }).print(result()), /无法读取/)
    assert.deepEqual([w.body.children.length, w.urls.size, w.log.includes('print')], [0, 0, false])
  })
  for (const world_ of [{ load: false }, { decode: () => new Promise(() => {}) }]) await t.test('超时', async () => {
    const w = world(world_)
    await assert.rejects(createBrowserPrint({ document: w.document, timeout: 20 }).print(result()), /超时/)
    assert.deepEqual([w.body.children.length, w.urls.size, w.log.includes('print')], [0, 0, false])
  })
  await t.test('取消', async () => {
    const w = world({ decode: () => new Promise(() => {}) }), controller = new AbortController()
    const pending = createBrowserPrint({ document: w.document }).print(result(), { signal: controller.signal })
    await Promise.resolve(); controller.abort(new Error('合成取消'))
    await assert.rejects(pending, /合成取消/)
    assert.deepEqual([w.body.children.length, w.urls.size, w.log.includes('print')], [0, 0, false])
  })
  await t.test('准备期间销毁', async () => {
    const w = world({ decode: () => new Promise(() => {}) }), port = createBrowserPrint({ document: w.document })
    const pending = port.print(result()); await Promise.resolve(); port.dispose()
    await assert.rejects(pending, /已关闭/)
    assert.deepEqual([w.body.children.length, w.urls.size, w.log.includes('print')], [0, 0, false])
  })
})

test('系统拒绝打印时原样报错并清理；同一时刻第二次调用被拒绝，不挤掉第一次', async () => {
  const w = world(), port = createBrowserPrint({ document: w.document, invoke: () => { throw new Error('合成系统拒绝') } })
  await assert.rejects(port.print(result()), /合成系统拒绝/)
  assert.deepEqual([w.body.children.length, w.urls.size], [0, 0])
  let release; const slow = world({ decode: () => new Promise(resolve => { release = resolve }) }), busy = createBrowserPrint({ document: slow.document })
  const first = busy.print(result()); await new Promise(resolve => setTimeout(resolve, 0))
  await assert.rejects(busy.print(result()), /正在准备/)
  release(); await first
  assert.equal(slow.log.filter(row => row === 'print').length, 1)
})
