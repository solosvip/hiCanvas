import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { react } from '@tldraw/state'
import { creationFixture } from './creation-test-fixture.mjs'
import { createCanvasOutputPort } from '../src/new-editor/output.js'
import { printWorld } from './print-world-fixture.mjs'

// #463: the new editor's host gives the editing layer its canvas output: ⌘⇧C copies the
// picture, the main menu's 导出为 and 全部导出为 download it, ⌘P prints it (#531); 透明 is one switch.
const geo = (id, x) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y: 100, props: { w: 100, h: 80 } })
const picture = format => ({ status: 'complete', mime: format === 'svg' ? 'image/svg+xml' : 'image/png', width: 10, height: 10,
  bytes: new TextEncoder().encode(format === 'svg' ? '<svg xmlns="http://www.w3.org/2000/svg"/>' : 'synthetic-png') })

// A page with just what a download touches: a link clicked, the file's address made and let go.
function page() {
  const events = [], body = { append: link => events.push(['append', link.download]) }
  const view = {
    Blob: class { constructor(parts, { type }) { this.type = type; this.size = parts[0].length } },
    URL: {
      createObjectURL: blob => { events.push(['address', blob.type, blob.size]); return 'blob:synthetic' },
      revokeObjectURL: url => events.push(['revoke', url]),
    },
    setTimeout: (done, ms) => setTimeout(done, ms),
  }
  const document = {
    body, defaultView: view,
    createElement: () => ({ click() { events.push(['click', this.href, this.download]) }, remove() { events.push(['remove', this.download]) } }),
  }
  return { canvas: { ownerDocument: document }, events }
}

async function open({ commands = [geo('a', 100), geo('b', 400)], clipboardFormats = ['svg', 'png'] } = {}) {
  const { canvas, events } = page(), renders = [], copies = [], prints = [], printer = { disposed: false }
  printer.print = async (result, { signal }) => { assert.ok(signal instanceof AbortSignal); prints.push([result.mime, result.width]) }
  printer.dispose = () => { printer.disposed = true }
  const clipboard = {
    availability: ({ format }) => clipboardFormats.includes(format) ? null : 'clipboard-unavailable',
    write: async (result, { format }) => { copies.push([format, result.mime]) },
  }
  const render = async (snapshot, options) => { renders.push(options); return picture(options.format) }
  const output = createCanvasOutputPort({ canvas, clipboard, render, printer })
  const f = await creationFixture({ commands, output: output.port })
  output.attach(f.session, f.interaction)
  return { ...f, output, events, renders, copies, prints, printer, close: () => { output.dispose(); f.close() } }
}

test('接上之前编辑层问输出只得到「不可用」、没有透明开关，接上之后才渲染；只能接一次', async () => {
  const output = createCanvasOutputPort({ canvas: page().canvas, render: () => assert.fail('不该渲染') })
  assert.equal(output.port.availability({ destination: 'download' }), 'output-unavailable')
  assert.deepEqual(output.port.run({ destination: 'download' }), { status: 'unavailable', reason: 'output-unavailable' })
  assert.equal(output.port.background(), null, '透明开关接上之前不在')
  assert.throws(() => output.port.setBackground(false), /output-detached/)
  const f = await open()
  try {
    assert.throws(() => f.output.attach(f.session, f.interaction), /output-attached/)
    assert.equal(f.output.port.availability({ destination: 'download' }), null)
  } finally { f.close() }
})

test('⌘⇧C 把所选复制成 PNG，不提交、不下载', async () => {
  const f = await open()
  try {
    f.interaction.select('first')
    await f.key('c', { metaKey: true, shiftKey: true, code: 'KeyC' })
    await new Promise(resolve => setTimeout(resolve, 10))
    assert.deepEqual(f.copies, [['png', 'image/png']])
    assert.deepEqual(f.renders.map(options => [options.format, options.ids]), [['png', ['shape:a']]])
    assert.equal(f.events.length + f.prints.length + f.commits.length, 0)
  } finally { f.close() }
})

test('⌘P 把所选交给打印，没选就打印整页：浅色、不带画板底色的 SVG，不提交、不下载、不复制；关掉画板时打印页一起收掉', async () => {
  const f = await open()
  try {
    assert.equal(f.interaction.canRunAction('print'), true)
    f.interaction.setOutputBackground(true)
    f.interaction.select('first')
    await f.key('p', { metaKey: true, code: 'KeyP' })
    await new Promise(resolve => setTimeout(resolve, 10))
    f.interaction.select('clear')
    await f.interaction.runAction('print')
    assert.deepEqual(f.renders.map(options => [options.format, options.ids, options.theme, options.background]), [
      ['svg', ['shape:a'], 'light', null], ['svg', undefined, 'light', null]])
    assert.deepEqual(f.prints, [['image/svg+xml', 10], ['image/svg+xml', 10]])
    assert.equal(f.events.length + f.copies.length + f.commits.length, 0)
  } finally { f.close() }
  assert.equal(f.printer.disposed, true)
})

test('正式应用不另给打印机时，画面放进画板所在页面里的隐藏打印页，交给系统打印；关掉画板时打印页一起收掉', async () => {
  const w = printWorld(), clipboard = { availability: () => null, write: async () => {} }
  const output = createCanvasOutputPort({ canvas: { ownerDocument: w.document }, clipboard, render: async () => picture('svg') })
  const f = await creationFixture({ commands: [geo('a', 100)], output: output.port })
  output.attach(f.session, f.interaction)
  try {
    await f.interaction.runAction('print')
    assert.deepEqual(w.log, ['append', 'print'])
    assert.equal(w.frames[0].frame.attributes.sandbox, 'allow-same-origin allow-modals')
    assert.equal(w.frames[0].main.children[0].tag, 'img')
  } finally { output.dispose(); f.close() }
  assert.equal(w.body.children.length, 0)
  assert.equal(w.urls.size, 0)
})

test('空画板不能打印，也不先渲染', async () => {
  const f = await open({ commands: [] })
  try {
    assert.equal(f.interaction.canRunAction('print'), false)
    await f.key('p', { metaKey: true, code: 'KeyP' })
    await new Promise(resolve => setTimeout(resolve, 10))
    assert.equal(f.renders.length + f.prints.length, 0)
  } finally { f.close() }
})

test('图片剪贴板不收这种格式时，复制为 PNG 不能按，也不先渲染', async () => {
  const f = await open({ clipboardFormats: ['svg'] })
  try {
    assert.equal(f.interaction.canRunAction('copy-as-png'), false)
    assert.equal(f.interaction.canRunAction('copy-as-svg'), true)
    assert.equal((await f.interaction.runAction('copy-as-png')).reason, 'clipboard-unavailable')
    assert.equal(f.renders.length, 0)
  } finally { f.close() }
})

test('导出为：有所选导所选，没选导整页；全部导出为不管选了什么都导整页；下载的文件名照格式，地址用完就收回', async () => {
  const f = await open()
  try {
    await f.interaction.runAction('export-as-svg')
    f.interaction.select('first')
    await f.interaction.runAction('export-as-png')
    await f.interaction.runAction('export-all-as-png')
    assert.deepEqual(f.renders.map(options => [options.format, options.ids]), [['svg', undefined], ['png', ['shape:a']], ['png', undefined]])
    assert.deepEqual(f.events.filter(([kind]) => kind === 'click'), [
      ['click', 'blob:synthetic', 'hiCanvas.svg'], ['click', 'blob:synthetic', 'hiCanvas.png'], ['click', 'blob:synthetic', 'hiCanvas.png']])
    assert.deepEqual(f.events.filter(([kind]) => kind === 'revoke').length, 3)
    assert.deepEqual(f.events.filter(([kind]) => kind === 'remove').length, 3)
    assert.equal(f.copies.length + f.commits.length, 0)
  } finally { f.close() }
})

test('空画板四个导出都不能按；锁定的对象照样能导出', async () => {
  const exports = ['export-as-svg', 'export-as-png', 'export-all-as-svg', 'export-all-as-png']
  const empty = await open({ commands: [] })
  try { assert.deepEqual(exports.map(id => empty.interaction.canRunAction(id)), [false, false, false, false]) } finally { empty.close() }
  const f = await open({ commands: [geo('a', 100)] })
  try {
    f.interaction.select('first')
    await f.interaction.runAction('toggle-lock')
    assert.deepEqual(exports.map(id => f.interaction.canRunAction(id)), [true, true, true, true])
    await f.interaction.runAction('export-all-as-svg')
    assert.equal(f.renders.length, 1)
  } finally { f.close() }
})

test('「透明」是复制、导出共用的一个开关：经编辑层关掉画板底色后都不带，界面能跟着它变', async () => {
  const f = await open(), seen = []
  const stop = react('透明', () => { seen.push(f.interaction.getOutputBackground()) })
  try {
    await f.interaction.runAction('export-all-as-png')
    f.interaction.setOutputBackground(false)
    await f.interaction.runAction('copy-as-svg')
    await f.interaction.runAction('export-as-png')
    assert.deepEqual(f.renders.map(options => options.background), ['board', null, null])
    assert.deepEqual(seen, [true, false])
  } finally { stop(); f.close() }
})
