import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture } from './test-helpers.mjs'
import { rasterFiles } from '../tools/renderer-preview/image-fixtures.js'
import { createBookmarkMediaClient } from '../tools/renderer-preview/bookmark-media-client.js'
import { decodeImageUpload } from './image-upload.mjs'

const url = 'https://www.youtube.com/watch?v=synthetic204', actor = 'ui:bookmarks'
const metadata = { title: 'Synthetic bookmark', description: 'Local images', url }
const dataUrl = `data:image/png;base64,${rasterFiles.png.base64}`
async function setup(t, lostUpload = false) {
  const f = await fixture(t), { id } = await f.workspace.open()
  await f.workspace.submitCommands(id, (await f.workspace.read(id)).revision, actor, () => [
    { type: 'insert_url', id: 'shape:bookmark', url }, { type: 'convert_url_shape', id: 'shape:bookmark', to: 'bookmark' },
  ])
  const uploaded = [], calls = []
  // This Node document substitutes only pixel decoding, which is exercised in
  // the separate native suite. Upload, receipts, SQLite/history and cleanup are
  // real production HTTP/filesystem operations in the test sandbox.
  const document = { createElement: () => ({ removeAttribute() {}, set src(value) {
    const info = decodeImageUpload(value); this.naturalWidth = info.w; this.naturalHeight = info.h
    queueMicrotask(() => this.onload?.())
  } }) }
  const client = createBookmarkMediaClient({ boardId: id, actor, document, fetch: async (path, options) => {
    const body = JSON.parse(options.body); calls.push(body)
    if (path === '/api/bookmark/preview') return Response.json({ metadata, media: { image: { status: 'ready', dataUrl }, favicon: { status: 'ready', dataUrl } }, notices: [] })
    assert.equal(path, `/api/canvas/reference?conversation=${id}`)
    const response = await fetch(f.base + path, options)
    if (body.purpose === 'file-import' && response.ok) {
      uploaded.push((await response.clone().json()).src)
      if (lostUpload && uploaded.length === 2) throw new TypeError('lost upload receipt')
    }
    return response
  } })
  const before = await f.workspace.read(id), shape = before.snapshot.store['shape:bookmark']
  const command = result => ({ type: 'set_bookmark_metadata', id: shape.id, assetId: shape.props.assetId, sourceUrl: shape.props.url, metadata: result.metadata,
    media: Object.fromEntries(Object.entries(result.media).map(([key, item]) => [key, item.src])) })
  return { ...f, id, before, shape, client, command, uploaded, calls,
    status: src => fetch(f.base + src).then(response => response.status),
    files: async () => (await readdir(await f.workspace.assetsDir(id)).catch(() => [])).sort(),
  }
}

for (const end of ['cancel', 'conflict', 'lost-upload-receipt']) test(`书签真实HTTP清理：${end}不留未保存资源，也不补发清图事务`, async t => {
  const f = await setup(t, end === 'lost-upload-receipt'), files = await f.files()
  const result = await f.client.prepareMetadata(url)
  if (end === 'conflict') {
    await f.workspace.submitCommands(f.id, f.before.revision, 'mcp:other', () => [{ type: 'update', id: f.shape.id, changes: { x: 20 } }])
    await assert.rejects(f.workspace.submitCommands(f.id, f.before.revision, actor, () => [f.command(result)]), error => error.status === 409)
  }
  if (end === 'lost-upload-receipt') assert.equal(result.media, null)
  await result.release()
  assert.equal(f.uploaded.length, 2)
  for (const src of f.uploaded) assert.equal(await f.status(src), 404)
  assert.deepEqual(await f.files(), files)
  const after = await f.workspace.read(f.id)
  if (end !== 'conflict') assert.deepEqual(after, f.before)
  assert.equal(after.snapshot.store[f.shape.props.assetId].props.image, '')
  assert.equal(f.calls.filter(body => body.purpose === 'file-import-abort').length, 1)
})

test('书签已保存而回执丢失：取消保护资源；一次撤销/重做恢复同一路径，互转不删历史文件', async t => {
  const f = await setup(t), prepared = await f.client.prepareMetadata(url)
  const saved = await f.workspace.submitCommands(f.id, f.before.revision, actor, () => [f.command(prepared)])
  await prepared.release()
  for (const src of f.uploaded) assert.equal(await f.status(src), 200)
  const undone = await f.workspace.undo(f.id, saved.revision, actor)
  assert.equal(undone.snapshot.store[f.shape.props.assetId].props.image, '')
  for (const src of f.uploaded) assert.equal(await f.status(src), 200)
  const redone = await f.workspace.redo(f.id, undone.revision, actor)
  assert.equal(redone.snapshot.store[f.shape.props.assetId].props.image, prepared.media.image.src)
  const converted = await f.workspace.submitCommands(f.id, redone.revision, actor, () => [{ type: 'convert_url_shape', id: f.shape.id, to: 'embed' }])
  assert.equal(converted.snapshot.store[f.shape.props.assetId], undefined)
  for (const src of f.uploaded) assert.equal(await f.status(src), 200)
  const restored = await f.workspace.undo(f.id, converted.revision, actor)
  assert.equal(restored.snapshot.store[f.shape.props.assetId].props.image, prepared.media.image.src)
})

test('刷新成功替换本地图片时保留旧文件供历史使用，重复释放不影响其它凭证', async t => {
  const f = await setup(t), first = await f.client.prepareMetadata(url)
  const a = await f.workspace.submitCommands(f.id, f.before.revision, actor, () => [f.command(first)]); await first.release()
  const second = await f.client.prepareMetadata(url)
  assert.notEqual(second.media.image.src, first.media.image.src)
  const b = await f.workspace.submitCommands(f.id, a.revision, actor, () => [f.command(second)]); await second.release(); await first.release()
  for (const src of f.uploaded) assert.equal(await f.status(src), 200)
  const undone = await f.workspace.undo(f.id, b.revision, actor)
  assert.equal(undone.snapshot.store[f.shape.props.assetId].props.image, first.media.image.src)
})

test('公开HTTP命令拒绝单独一格的其它画板预览图，不得绕过宿主画板归属', async t => {
  const f = await setup(t)
  const operation = { type: 'set_bookmark_metadata', id: f.shape.id, assetId: f.shape.props.assetId, sourceUrl: f.shape.props.url, metadata,
    media: { image: '/c/another-board/assets/new-media-import-preview.png' } }
  const result = await f.api(`/api/canvas/operations?conversation=${f.id}`, 'POST', { expectedRevision: f.before.revision, operations: [operation] }, { 'x-hicanvas-actor': actor })
  assert.equal(result.status, 400)
  assert.deepEqual(await f.workspace.read(f.id), f.before)
})

test('旧快照保存入口也拒绝外板image，漏洞不依赖本单新增媒体命令', async t => {
  const f = await setup(t)
  for (const image of ['/c/another-board/assets/foreign.png', `/c/${f.id}/assets/../../another-board/assets/foreign.png`, 'http://localhost:43218/c/another-board/assets/foreign.png']) {
    const snapshot = structuredClone(f.before.snapshot)
    snapshot.store[f.shape.id].x += 10
    snapshot.store[f.shape.props.assetId].props.image = image
    const result = await f.api(`/api/canvas?conversation=${f.id}`, 'PUT', { expectedRevision: f.before.revision, snapshot })
    assert.equal(result.status, 400)
    assert.deepEqual(await f.workspace.read(f.id), f.before)
  }
})

test('公开HTTP命令接受本画板上传回执，释放凭证后仍能读取两格资源', async t => {
  const f = await setup(t), prepared = await f.client.prepareMetadata(url)
  const result = await f.api(`/api/canvas/operations?conversation=${f.id}`, 'POST', {
    expectedRevision: f.before.revision, operations: [f.command(prepared)],
  }, { 'x-hicanvas-actor': actor })
  assert.equal(result.status, 200)
  await prepared.release()
  const saved = await f.workspace.read(f.id)
  assert.equal(saved.snapshot.store[f.shape.props.assetId].props.image, prepared.media.image.src)
  for (const src of f.uploaded) assert.equal(await f.status(src), 200)
})

test('旧快照的外站图片照旧保留，文字刷新不迁移或重写远程图片地址', async t => {
  const f = await setup(t), snapshot = structuredClone(f.before.snapshot)
  const remote = { image: 'https://old.example.net/picture.png', favicon: 'https://old.example.net/icon.png' }
  Object.assign(snapshot.store[f.shape.props.assetId].props, remote)
  const legacy = await f.workspace.replaceLegacySnapshot(f.id, f.before.revision, snapshot)
  const operation = { type: 'set_bookmark_metadata', id: f.shape.id, assetId: f.shape.props.assetId, sourceUrl: url,
    metadata: { ...metadata, title: 'Refreshed legacy card' } }
  const result = await f.api(`/api/canvas/operations?conversation=${f.id}`, 'POST', {
    expectedRevision: legacy.revision, operations: [operation],
  }, { 'x-hicanvas-actor': actor })
  assert.equal(result.status, 200)
  const saved = await f.workspace.read(f.id), props = saved.snapshot.store[f.shape.props.assetId].props
  assert.equal(props.image, remote.image); assert.equal(props.favicon, remote.favicon)
  assert.equal(props.title, 'Refreshed legacy card')
})

test('旧式本机image与favicon路径一同规范成本画板资源地址，读取后不退回裸路径', async t => {
  const f = await setup(t), snapshot = structuredClone(f.before.snapshot), directory = await f.workspace.assetsDir(f.id)
  await mkdir(directory, { recursive: true })
  for (const name of ['legacy-preview.png', 'legacy-icon.png']) await writeFile(join(directory, name), Buffer.from(rasterFiles.png.base64, 'base64'))
  Object.assign(snapshot.store[f.shape.props.assetId].props, { image: '/assets/legacy-preview.png', favicon: '/assets/legacy-icon.png?old=1#icon' })
  const saved = await f.workspace.replaceLegacySnapshot(f.id, f.before.revision, snapshot)
  const expected = { image: `/c/${f.id}/assets/legacy-preview.png`, favicon: `/c/${f.id}/assets/legacy-icon.png?old=1#icon` }
  for (const state of [saved, await f.workspace.read(f.id)]) {
    const props = state.snapshot.store[f.shape.props.assetId].props
    assert.equal(props.image, expected.image); assert.equal(props.favicon, expected.favicon)
    assert.equal(props.src, url)
  }
  for (const src of Object.values(expected)) assert.equal(await f.status(src), 200)
})
