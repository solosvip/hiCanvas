import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaUploadAttempt } from '../src/new-editor/media-upload-attempt.js'
import { createFlattenUpload } from '../src/new-editor/flatten-upload.js'

test('准备SVG不申请租约，上传先登记，取消使用独立信号并携带同一凭证', async t => {
  const calls = [], abort = new AbortController()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body); calls.push({ url, ...options, body })
    return Response.json(body.purpose === 'file-import-begin' ? { importToken: 'synthetic-lease' } : { src: '/synthetic', remaining: 0 })
  })
  const attempt = createMediaUploadAttempt({ metadata: { conversationId: 'synthetic', actor: 'ui:flatten' }, fileCount: 1, signal: abort.signal })
  await attempt.request({ purpose: 'file-import-prepare', dataUrl: 'svg' })
  assert.equal(attempt.hasToken(), false)
  await attempt.request({ purpose: 'file-import', dataUrl: 'prepared' })
  abort.abort(); await attempt.abort()
  assert.deepEqual(calls.map(c => c.body.purpose), ['file-import-prepare', 'file-import-begin', 'file-import', 'file-import-abort'])
  assert.equal(calls[2].body.importToken, 'synthetic-lease')
  assert.equal(calls[3].body.importToken, 'synthetic-lease')
  assert.equal(calls[3].signal.aborted, false)
  assert.equal(calls[3].keepalive, true)
  assert.equal(calls[2].headers['x-hicanvas-actor'], 'ui:flatten')
})

test('租约回执迟到于取消也保留凭证供清理，不发送文件', async t => {
  const signal = new AbortController(), purposes = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body); purposes.push(body.purpose)
    if (body.purpose === 'file-import-begin') { signal.abort(); return Response.json({ importToken: 'late-lease' }) }
    assert.equal(body.importToken, 'late-lease'); return Response.json({ remaining: 0 })
  })
  const attempt = createMediaUploadAttempt({ metadata: { conversationId: 'synthetic' }, fileCount: 1, signal: signal.signal })
  await assert.rejects(attempt.request({ purpose: 'file-import', dataUrl: 'png' }))
  await attempt.abort()
  assert.deepEqual(purposes, ['file-import-begin', 'file-import-abort'])
})

test('扁平化宿主只接受本画板、类型与尺寸一致的静态图片回执', async t => {
  const id = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222'
  const rendered = { mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]), width: 100, height: 60 }
  let reply = { src: `/c/${id}/assets/synthetic-media-import-flat.png`, mimeType: 'image/png', w: 100, h: 60, isAnimated: false }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body); calls.push(body)
    return Response.json(body.purpose === 'file-import-begin' ? { importToken: 'lease' } : reply)
  })
  const port = createFlattenUpload({ metadata: { persistent: true, conversationId: id }, document: {}, host: {}, format: 'png' })
  const good = await port.begin({ signal: new AbortController().signal, fileCount: 1 }).upload(rendered)
  assert.equal(good.src, reply.src)
  for (const patch of [{ src: `/c/${other}/assets/a.png` }, { w: 101 }, { mimeType: 'image/svg+xml' }, { isAnimated: true }, { src: `/c/${id}/assets/%2e%2e/a.png` }, { src: `/c/${id}/assets/a.png?evil` }, { src: `/c/${id}/assets/synthetic.png` }, { src: `/c/${id}/assets/synthetic-media-import-flat.svg` }]) {
    reply = { ...good, ...patch }
    await assert.rejects(port.begin({ signal: new AbortController().signal, fileCount: 1 }).upload(rendered), /这一步没做成（flatten-(?:receipt|render)）/)
  }
  assert.ok(calls.filter(row => row.purpose === 'file-import').every(row => row.dataUrl === 'data:image/png;base64,iVBORw=='))
})

test('#236扁平化N张共用一次上传凭证：开始一次、数量等于张数，越界数量在任何请求前拒绝', async t => {
  const id = '11111111-1111-4111-8111-111111111111', calls = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body); calls.push(body)
    return Response.json(body.purpose === 'file-import-begin' ? { importToken: 'lease' } : { src: `/c/${id}/assets/synthetic-media-import-n${calls.length}.png`, mimeType: 'image/png', w: 100, h: 60, isAnimated: false })
  })
  const port = createFlattenUpload({ metadata: { persistent: true, conversationId: id }, document: {}, host: {}, format: 'png' })
  for (const fileCount of [0, 101, 1.5, undefined]) assert.throws(() => port.begin({ signal: new AbortController().signal, fileCount }), /flatten-count/)
  assert.equal(calls.length, 0)
  const attempt = port.begin({ signal: new AbortController().signal, fileCount: 3 }), rendered = { mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]), width: 100, height: 60 }
  for (let n = 0; n < 3; n++) await attempt.upload(rendered)
  await attempt.abort()
  assert.deepEqual(calls.map(row => row.purpose), ['file-import-begin', 'file-import', 'file-import', 'file-import', 'file-import-abort'])
  assert.equal(calls[0].fileCount, 3); assert.ok(calls.slice(1).every(row => row.importToken === 'lease'))
})

// #465: the new editor's host gives every board's editor the port, the first board kept from
// before (`legacy`) too; an id the service would not take is refused before any request.
test('扁平化端口认本机服务的画板名：生成的编号和 legacy 都行，别的拒绝', () => {
  const port = conversationId => createFlattenUpload({ metadata: { persistent: true, conversationId }, document: {}, host: {}, format: 'png' })
  assert.equal(port('legacy').format, 'png')
  assert.equal(port('11111111-1111-4111-8111-111111111111').format, 'png')
  for (const id of ['', 'legacy2', '../legacy', 'LEGACY', '1111']) assert.throws(() => port(id), /flatten-setup/)
  const preview = { metadata: { persistent: false, conversationId: 'legacy' }, document: {}, host: {}, format: 'png' }
  assert.throws(() => createFlattenUpload(preview), /flatten-setup/)
})

// The SVG flatten sends the picture to be cleaned first (no lease needed for that); what comes
// back must still be an SVG data address, or nothing is saved and no lease is taken.
test('SVG 扁平化：准备回执必须仍是 SVG 数据地址，别的格式在保存前拒绝', async t => {
  const id = '11111111-1111-4111-8111-111111111111', calls = []
  let prepared = 'data:image/svg+xml;base64,PHN2Zy8+'
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body); calls.push(body.purpose)
    if (body.purpose === 'file-import-begin') return Response.json({ importToken: 'lease' })
    if (body.purpose === 'file-import-prepare') return Response.json({ dataUrl: prepared })
    return Response.json({ src: `/c/${id}/assets/synthetic-media-import-flat.svg`, mimeType: 'image/svg+xml', w: 100, h: 60, isAnimated: false })
  })
  const port = createFlattenUpload({ metadata: { persistent: true, conversationId: id }, document: {}, host: {}, format: 'svg' })
  const rendered = { mime: 'image/svg+xml', bytes: new TextEncoder().encode('<svg/>'), width: 100, height: 60 }
  const saved = await port.begin({ signal: new AbortController().signal, fileCount: 1 }).upload(rendered)
  assert.equal(saved.mimeType, 'image/svg+xml')
  assert.deepEqual(calls, ['file-import-prepare', 'file-import-begin', 'file-import'])
  for (const reply of ['data:image/png;base64,iVBORw==', 'data:text/html;base64,PHA+', 42]) {
    prepared = reply; calls.length = 0
    await assert.rejects(port.begin({ signal: new AbortController().signal, fileCount: 1 }).upload(rendered), /flatten-svg/)
    assert.deepEqual(calls, ['file-import-prepare'])
  }
})
