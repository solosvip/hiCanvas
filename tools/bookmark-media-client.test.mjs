import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createBookmarkMediaClient } from '../src/new-editor/bookmark-media-client.js'
import { describe } from '../src/app-language.js'
import { rasterFiles } from './renderer-preview/image-fixtures.js'
import { decodeImageUpload } from '../server/image-upload.mjs'

const metadata = { title: 'Synthetic media', description: 'Public page', url: 'https://site.example.invalid/' }
const absent = { metadata, media: { image: { status: 'absent' }, favicon: { status: 'absent' } }, notices: [] }
const ready = type => ({ status: 'ready', dataUrl: `data:${rasterFiles[type].mimeType};base64,${rasterFiles[type].base64}` })
function setup(preview = absent, mode = '', intercept) {
  const calls = [], decodes = [], notices = []
  const doc = { createElement: () => ({ removeAttribute() {}, set src(value) {
    decodes.push(value)
    if (mode === 'decode-fail' && decodes.length === 2) { queueMicrotask(() => this.onerror?.()); return }
    const image = decodeImageUpload(value)
    this.naturalWidth = image.w; this.naturalHeight = image.h
    if (mode === 'zero-size') this.naturalWidth = 0
    if (mode === 'wide-size') this.naturalWidth = 16385
    if (mode === 'pixel-size') { this.naturalWidth = 10000; this.naturalHeight = 10000 }
    queueMicrotask(() => this.onload?.())
  } }) }
  let uploads = 0
  const fetch = async (path, options) => {
    const body = JSON.parse(options.body); calls.push({ path, body, options })
    const intercepted = await intercept?.(path, body, options)
    if (intercepted) return intercepted
    if (path === '/api/bookmark/preview') return mode === 'metadata-error' ? Response.json({ error: { code: 'target_not_public', message: 'secret response' } }, { status: 400 }) : Response.json(preview)
    assert.equal(path, '/api/canvas/reference?conversation=synthetic-board')
    if (mode === 'begin-fail' && body.purpose === 'file-import-begin') return Response.json({ error: 'secret rejection' }, { status: 429 })
    if (body.purpose === 'file-import-begin') return Response.json({ importToken: 'synthetic-token' })
    if (body.purpose === 'file-import-abort') return Response.json({ remaining: mode === 'cleanup-fail' ? 1 : 0 })
    assert.equal(body.purpose, 'file-import'); assert.equal(body.importToken, 'synthetic-token')
    const n = ++uploads
    if (mode === 'upload-fail' && n === 2) return Response.json({ error: 'arbitrary upstream text' }, { status: 503 })
    return Response.json({ src: `/c/${mode === 'wrong-board' ? 'another-board' : 'synthetic-board'}/assets/new-media-import-${n}.png` })
  }
  return { calls, decodes, notices, client: createBookmarkMediaClient({ boardId: 'synthetic-board', actor: 'ui:bookmarks', document: doc, fetch, onNotice: value => notices.push(value) }) }
}

test('无候选只读固定preview入口，不申请上传凭证；释放句柄幂等', async () => {
  const f = setup(), result = await f.client.prepareMetadata(metadata.url)
  assert.deepEqual(result.metadata, metadata)
  assert.deepEqual(result.media, absent.media)
  await result.release(); await result.release()
  assert.equal(f.calls.length, 1); assert.equal(f.decodes.length, 0)
  assert.deepEqual(f.calls[0].body, { url: metadata.url })
  assert.equal(f.calls[0].options.credentials, 'omit')
  assert.equal(f.calls[0].options.redirect, 'error')
})

test('两张图分别解码后才申请一次无guard凭证，上传回执只接受当前画板；release只发一次', async () => {
  const f = setup({ ...absent, media: { image: ready('png'), favicon: ready('jpeg') } })
  const result = await f.client.prepareMetadata(metadata.url)
  assert.equal(f.decodes.length, 2)
  assert.deepEqual(result.media, {
    image: { status: 'ready', src: '/c/synthetic-board/assets/new-media-import-1.png' },
    favicon: { status: 'ready', src: '/c/synthetic-board/assets/new-media-import-2.png' },
  })
  const begin = f.calls.find(row => row.body.purpose === 'file-import-begin')
  assert.deepEqual(begin.body, { purpose: 'file-import-begin', fileCount: 2 })
  assert.equal(begin.options.headers['x-hicanvas-actor'], 'ui:bookmarks')
  await Promise.all([result.release(), result.release()])
  const abort = f.calls.filter(row => row.body.purpose === 'file-import-abort')
  assert.equal(abort.length, 1); assert.equal(abort[0].options.keepalive, true)
  assert.equal(abort[0].options.signal.aborted, false)
})

test('内容和宿主解码各格独立，坏图标不妨碍合格预览图保存', async () => {
  for (const mode of ['', 'decode-fail']) {
    const f = setup({ ...absent, media: { image: ready('png'), favicon: mode ? ready('jpeg') : { status: 'failed', code: 'unsupported_content_type' } } }, mode)
    const result = await f.client.prepareMetadata(metadata.url)
    assert.equal(result.media.image.status, 'ready'); assert.equal(result.media.favicon.status, 'failed')
    assert.equal(f.calls.find(row => row.body.purpose === 'file-import-begin').body.fileCount, 1)
    assert.equal(f.calls.filter(row => row.body.purpose === 'file-import').length, 1)
    await result.release()
  }
})

test('页面错误保留安全错误码，任何响应文本不能成为提示', async () => {
  for (const code of ['metadata_timeout', 'metadata_busy', 'rate_limited', 'redirect_rejected', 'upstream_too_large', 'invalid_html']) {
    const f = setup(absent, '', () => Response.json({ error: { code, message: 'untrusted text' } }, { status: 422 }))
    await assert.rejects(f.client.prepareMetadata(metadata.url), error => error.code === code && !error.message.includes('untrusted'))
    assert.equal(f.calls.length, 1)
  }
})

test('畸形长度、非JSON、流式超限和非法UTF8在DOM/上传前拒绝并取消响应体', async () => {
  for (const kind of ['length', 'type', 'stream', 'utf8']) {
    let cancelled = false
    const bytes = kind === 'stream' ? new Uint8Array(4 * 1024 * 1024) : kind === 'utf8' ? Uint8Array.from([255]) : new TextEncoder().encode(JSON.stringify(absent))
    const stream = new ReadableStream({ start(controller) { controller.enqueue(bytes); if (kind !== 'stream') controller.close() }, cancel() { cancelled = true } })
    const f = setup(absent, '', () => new Response(stream, { headers: { 'content-type': kind === 'type' ? 'text/html' : 'application/json', ...(kind === 'length' && { 'content-length': '-1' }) } }))
    await assert.rejects(f.client.prepareMetadata(metadata.url), undefined, kind)
    assert.equal(f.decodes.length, 0); assert.equal(f.calls.length, 1)
    if (kind === 'stream') assert.equal(cancelled, true)
  }
})

test('上传回执丢失后仍用已知凭证清理，取消中的准备不能返回可提交结果', async () => {
  for (const aborted of [false, true]) {
    const controller = new AbortController()
    const f = setup({ ...absent, media: { image: ready('png'), favicon: { status: 'absent' } } }, '', (_path, body) => {
      if (body.purpose !== 'file-import') return
      if (aborted) controller.abort()
      throw new TypeError('lost receipt')
    })
    const pending = f.client.prepareMetadata(metadata.url, { signal: controller.signal })
    if (aborted) await assert.rejects(pending, { name: 'AbortError' })
    else assert.equal((await pending).media, null)
    const cleanup = f.calls.filter(row => row.body.purpose === 'file-import-abort')
    assert.equal(cleanup.length, 1); assert.equal(cleanup[0].options.signal.aborted, false)
  }
})

test('清理不完全必须披露，不可把remaining非零当成清干净', async () => {
  const f = setup({ ...absent, media: { image: ready('png'), favicon: { status: 'absent' } } }, 'cleanup-fail')
  const result = await f.client.prepareMetadata(metadata.url)
  await assert.rejects(result.release())
  assert.deepEqual(f.notices.map(notice => describe(notice, 'zh-cn')), ['本次临时文件未完全清理，请稍后重试。'])
  assert.deepEqual(f.notices.map(notice => describe(notice, 'en')), ['Some temporary files weren’t cleaned up; try again later.'])
  await assert.rejects(result.release()); assert.equal(f.calls.filter(row => row.body.purpose === 'file-import-abort').length, 1)
})

test('零尺寸、单边和总像素越界均在申请凭证前拒绝；凭证申请失败不写任何半成品', async () => {
  for (const mode of ['zero-size', 'wide-size', 'pixel-size', 'begin-fail']) {
    const f = setup({ ...absent, media: { image: ready('png'), favicon: { status: 'absent' } } }, mode)
    const result = await f.client.prepareMetadata(metadata.url)
    assert.equal(f.calls.some(row => row.body.purpose === 'file-import'), false)
    assert.equal(f.calls.some(row => row.body.purpose === 'file-import-abort'), false)
    if (mode === 'begin-fail') { assert.equal(result.media, null); assert.ok(result.notices.includes('upload_failed')) }
    else { assert.equal(result.media.image.status, 'failed'); assert.equal(f.calls.length, 1) }
  }
})

test('客户端一分钟总期限覆盖迟到网页响应，过期后不解码、不申请凭证', async t => {
  const original = AbortSignal.timeout.bind(AbortSignal), timeout = new AbortController()
  t.mock.method(AbortSignal, 'timeout', ms => ms === 60000 ? timeout.signal : original(ms))
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = setup({ ...absent, media: { image: ready('png'), favicon: ready('png') } }, '', async path => {
    if (path === '/api/bookmark/preview') await gate
  })
  const pending = f.client.prepareMetadata(metadata.url)
  timeout.abort(); release()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(f.decodes.length, 0); assert.equal(f.calls.length, 1)
})

for (const mode of ['upload-fail', 'wrong-board']) test(`${mode}清理整个上传批次，两格均不返回半成品路径`, async () => {
  const f = setup({ ...absent, media: { image: ready('png'), favicon: ready('jpeg') } }, mode)
  const result = await f.client.prepareMetadata(metadata.url)
  assert.equal(result.media, null); assert.ok(result.notices.includes('upload_failed'))
  assert.equal(f.calls.filter(row => row.body.purpose === 'file-import-abort').length, 1)
  await result.release(); assert.equal(f.calls.filter(row => row.body.purpose === 'file-import-abort').length, 1)
})

test('preview额外HTML/凭证字段和非公开网络错误都不能进入DOM或上传', async () => {
  for (const preview of [{ ...absent, html: '<script>evil()</script>' }, { ...absent, importToken: 'untrusted' }]) {
    const f = setup(preview)
    await assert.rejects(f.client.prepareMetadata(metadata.url))
    assert.equal(f.decodes.length, 0); assert.equal(f.calls.length, 1)
  }
  const f = setup(absent, 'metadata-error')
  await assert.rejects(f.client.prepareMetadata(metadata.url), error => error.code === 'target_not_public' && !error.message.includes('secret'))
})
