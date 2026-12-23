import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHiCanvasService } from '../server/local-service.mjs'
import { loadGeneratedFrame } from '../renderer/index.js'
import { createPageExport, pageFileName } from '../src/new-editor/page-export.js'

// #443: 导出 on a web page's or film's toolbar, as the old app's on 2026-12-05: what each format
// reads, draws or renders, and the name the file is handed to the browser under.
const page = (id, { w = 400, h = 225, meta = {}, url = 'data:text/html,<p>a</p>' } = {}) => ({
  id, typeName: 'shape', type: 'embed', props: { w, h, url },
  meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: '/c/b1/assets/42-probe-page.html', ...meta },
})
function setup(shapes) {
  const records = new Map(shapes.map(shape => [shape.id, shape])), calls = [], saved = []
  const document = { defaultView: { fetch: globalThis.fetch, Blob } }
  const exportPage = createPageExport({
    session: { store: { get: id => records.get(id) } }, document, host: 'board',
    read: async (shape, options) => { calls.push(['read', shape.id, Boolean(options.signal), options.pictures]); return `<html>${shape.id}</html>` },
    capture: async (shape, options) => { calls.push(['capture', shape.id, options.scale, options.host]); return 'data:image/png;base64,iVBORw0K' },
    film: async options => {
      calls.push(['film', options.html, options.width, options.height, options.duration, options.sourceUrl])
      options.onProgress(0.5)
      return new Blob(['mp4'], { type: 'video/mp4' })
    },
    save: async (doc, blob, name, signal) => { saved.push([name, blob.type, await blob.text(), doc === document, signal]) },
  })
  return { exportPage, calls, saved }
}

test('导出为 HTML：读出存着的网页（本机图片已写进去），按网页自己的文件名存成 .html', async () => {
  const f = setup([page('shape:web')]), signal = new AbortController().signal
  assert.deepEqual(await f.exportPage('shape:web', 'html', { signal }), { fileName: '42-probe-page.html' })
  assert.deepEqual(f.calls, [['read', 'shape:web', true, true]])
  assert.deepEqual(f.saved, [['42-probe-page.html', 'text/html', '<html>shape:web</html>', true, signal]])
})

test('导出为图片：照画板上的样子截成 PNG，一个点两个像素，宽过 1000 点 1.5 个，过 1600 点 1 个', async () => {
  const f = setup([page('shape:a'), page('shape:b', { w: 1200 }), page('shape:c', { h: 1700 })])
  for (const id of ['shape:a', 'shape:b', 'shape:c']) await f.exportPage(id, 'image')
  assert.deepEqual(f.calls, [['capture', 'shape:a', 2, 'board'], ['capture', 'shape:b', 1.5, 'board'], ['capture', 'shape:c', 1, 'board']])
  assert.deepEqual(f.saved.map(([name, type]) => [name, type]), Array(3).fill(['42-probe-page.png', 'image/png']))
})

test('导出为影片：从头渲染成 MP4（尺寸、时长、来源照影片的），进度一路报；不是影片不导', async () => {
  const film = page('shape:film', { w: 640, h: 360, meta: { cowartFilm: true, cowartFilmDuration: 3, cowartHtmlDraftAssetUrl: '/c/b1/assets/7-film.html' } })
  const plain = page('shape:plain', { meta: { cowartFilm: true, cowartHtmlDraftAssetUrl: undefined } })
  const f = setup([film, plain, page('shape:web')]), progress = []
  assert.deepEqual(await f.exportPage('shape:film', 'film', { onProgress: value => progress.push(value) }), { fileName: '7-film.mp4' })
  await f.exportPage('shape:plain', 'film')
  assert.deepEqual(f.calls.filter(([kind]) => kind === 'film'), [
    ['film', '<html>shape:film</html>', 640, 360, 3, '/c/b1/assets/7-film.html'], ['film', '<html>shape:plain</html>', 400, 225, 15, undefined]])
  assert.deepEqual(progress, [0.5])
  assert.deepEqual(f.saved.map(([name, type, body]) => [name, type, body]), [['7-film.mp4', 'video/mp4', 'mp4'], ['ai-draft.mp4', 'video/mp4', 'mp4']])
  await assert.rejects(f.exportPage('shape:web', 'film'), /请选择 AI 影片/)
})

test('AI 写进画板的影片导得出：网页整段存在画板里，送给内容服务的来源是它自己的文件（#736）', async t => {
  const root = await mkdtemp(join(tmpdir(), 'page-export-')), distDir = join(root, 'dist')
  await mkdir(distDir); await writeFile(join(distDir, 'index.html'), '')
  const service = createHiCanvasService({ distDir, canvasDir: join(root, 'canvas'), settingsDir: join(root, 'settings') })
  await new Promise(resolve => service.listen(0, '127.0.0.1', resolve))
  globalThis.location = { origin: `http://127.0.0.1:${service.address().port}`, search: '' }
  t.after(async () => {
    delete globalThis.location
    service.closeAllConnections()
    await new Promise(resolve => service.close(resolve))
    await rm(root, { recursive: true, force: true })
  })
  const ask = (path, options = {}) => fetch(new URL(path, location.origin), {
    ...options, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json', ...options.headers } })
  const api = async (path, body) => (await ask(path, body && { method: 'POST', body: JSON.stringify(body) })).json()
  const { conversation } = await api('/api/conversations/open', { createNew: true, title: '合成影片' }), board = `?conversation=${conversation.id}`
  const made = await api(`/api/canvas/html${board}`, { expectedRevision: (await api(`/api/canvas${board}`)).revision,
    htmlContent: '<h1>合成影片</h1>', fileName: 'film.html', shapeMeta: { cowartFilm: true, cowartFilmDuration: 2 } })
  const shape = (await api(`/api/canvas${board}`)).snapshot.store[made.shapeId], pages = []
  assert.match(shape.props.url, /^data:text\/html/, '服务现在不把网页整段存进画板了，这条测试要跟着改')
  const exportPage = createPageExport({ session: { store: { get: () => shape } }, document: { defaultView: { Blob } }, host: null,
    read: async () => '<h1>合成影片</h1>', save: async () => {},
    film: async ({ html, sourceUrl }) => { pages.push(await loadGeneratedFrame(html, { sourceUrl, fetcher: ask })); return new Blob([]) } })
  await exportPage(made.shapeId, 'film')
  assert.equal(pages.length, 1)
  await pages[0].dispose()
})

test('不是生成的网页时不导', async () => {
  const outside = { id: 'shape:outside', typeName: 'shape', type: 'embed', meta: {},
    props: { w: 300, h: 200, url: 'https://www.youtube.com/watch?v=abcdefghijk' } }
  const f = setup([outside])
  await assert.rejects(f.exportPage('shape:outside', 'html'), /请选择一个已生成网页的 AI 网页/)
  await assert.rejects(f.exportPage('shape:none', 'html'), /请选择一个已生成网页的 AI 网页/)
  assert.deepEqual(f.saved, [])
})

test('文件名：取网页自己文件的名字（解开百分号、去掉 .html），旧版虚拟地址也认；没有自己的文件时叫 ai-draft', () => {
  const named = (meta, url) => pageFileName({ props: { url }, meta }, 'html')
  assert.equal(named({ cowartHtmlDraftAssetUrl: '/page-assets/b1/x%20y.HTM?v=2' }), 'x y.html')
  assert.equal(named({ cowartHtmlDraftAssetUrl: 'http://cowart.local/c/b1/assets/old.html#top' }), 'old.html')
  assert.equal(named({}, 'http://cowart.local/assets/from-url.html'), 'from-url.html')
  assert.equal(named({ cowartHtmlDraftAssetUrl: '/assets/a%E0.html' }), 'a%E0.html')
  assert.equal(named({ cowartHtmlDraftAssetUrl: 'https://example.com/assets/x.html' }, 'data:text/html,<p>a</p>'), 'ai-draft.html')
  assert.equal(named({ cowartHtmlDraftAssetUrl: '/assets/picture.png' }), 'ai-draft.html')
})
