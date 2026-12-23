import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cowartImageSlideHtml, cowartSlidesPlayerHtml } from '../src/slides-export-html.js'
import { createSlidesExport } from '../src/new-editor/slides-export.js'

// #443 part 5: 导出 on a slide set's toolbar, as the old app's on 2026-12-05: its pages in their order,
// each saved by the local service in a folder of the set's name; pictures or HTML with Play.html.
const picture = 'data:image/png;base64,iVBORw0K'
const deck = { id: 'shape:deck', typeName: 'shape', type: 'frame', props: { w: 900, h: 300, name: ' 发布会 ' }, meta: { cowartAiSlides: true } }
const child = (id, type, x, props, meta = {}) => ({ id, typeName: 'shape', type, parentId: 'shape:deck', x, y: 20, index: 'a1', props, meta })
const records = [
  deck,
  child('shape:page', 'embed', 400, { w: 1200, h: 675, url: 'http://cowart.local/c/b1/assets/7-page.html' },
    { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: 'http://cowart.local/c/b1/assets/7-page.html' }),
  child('shape:image', 'image', 20, { w: 300, h: 200, assetId: 'asset:photo' }),
  child('shape:note', 'geo', 700, { w: 100, h: 100 }),
  { id: 'asset:photo', typeName: 'asset', type: 'image', props: { src: '/c/b1/assets/photo.png' } },
  { id: 'shape:empty', typeName: 'shape', type: 'frame', props: { w: 200, h: 120, name: '' }, meta: { cowartAiSlides: true } },
]
function setup({ prepared = {} } = {}) {
  const store = new Map(records.map(record => [record.id, record])), calls = [], saved = []
  const channel = {
    saveExport: async file => { saved.push(file); return { ok: true, directoryName: file.uniqueDirectory ? `${file.directoryName}-2` : file.directoryName } },
    prepareSlides: async pages => {
      calls.push(['prepare', pages])
      return { pages: pages.map((_, n) => `<p>${n + 1}</p>`), playerScript: 'function hiCanvasOfflineSlides(){}', ...prepared }
    },
  }
  const exportSlides = createSlidesExport({
    session: { store: { get: id => store.get(id), allRecords: () => [...store.values()], getStoreSnapshot: () => ({ store: 'board' }) } },
    channel, document: 'window', host: 'board', theme: () => 'dark',
    render: async (snapshot, options) => { calls.push(['render', snapshot.store, options]); return { status: 'complete', bytes: new Uint8Array([1, 2, 3]) } },
    capture: async (shape, options) => { calls.push(['capture', shape.id, options.scale, options.host]); return picture },
    read: async (shape, options) => { calls.push(['read', shape.id, options.pictures]); return `<html>${shape.id}</html>` },
    fetch: async address => { calls.push(['fetch', address]); return new Response(new Blob(['png'], { type: 'image/png' })) },
  })
  return { exportSlides, calls, saved }
}
const text = dataUrl => Buffer.from(dataUrl.split(',')[1], 'base64').toString()

test('导出为图片：按页序（左到右）一页一张 PNG，存进以幻灯片名字命名、不重名的文件夹', async () => {
  const f = setup()
  assert.deepEqual(await f.exportSlides('shape:deck', 'image'), {})
  const [render, capture] = f.calls
  assert.deepEqual(render.slice(0, 2), ['render', 'board'])
  const { signal, ...options } = render[2]
  assert.deepEqual(options, {
    theme: 'dark', background: 'board', format: 'png', scale: 1, padding: 0, ids: ['shape:image'], document: 'window', host: 'board',
  })
  assert.deepEqual(capture, ['capture', 'shape:page', 1.5, 'board'], '生成的网页照它自己的导出为图片，宽过 1000 点一个点 1.5 个像素')
  assert.deepEqual(f.saved.map(({ dataUrl, ...file }) => [dataUrl.slice(0, 22), file]), [
    ['data:image/png;base64,', { fileName: 'page-01.png', mimeType: 'image/png', directoryName: '发布会', overwrite: true, uniqueDirectory: true }],
    ['data:image/png;base64,', { fileName: 'page-02.png', mimeType: 'image/png', directoryName: '发布会-2', overwrite: true, uniqueDirectory: false }],
  ])
  assert.equal(f.saved[1].dataUrl, picture)
})

test('导出为 HTML：网页照存着的原样、图片做成单独一页交给本机服务打包，存 pages/page-NN.html 再存 Play.html，说出要联网的资源', async () => {
  const f = setup({ prepared: { externalResources: ['https://fonts.example/a.css'] } })
  assert.deepEqual(await f.exportSlides('shape:deck', 'html'), { online: ['https://fonts.example/a.css'] })
  assert.deepEqual(f.calls.slice(0, 2), [['fetch', '/c/b1/assets/photo.png'], ['read', 'shape:page', undefined]])
  assert.deepEqual(f.calls[2], ['prepare', [
    { html: cowartImageSlideHtml('data:image/png;base64,cG5n', '发布会 · 1'), sourceUrl: undefined },
    { html: '<html>shape:page</html>', sourceUrl: '/c/b1/assets/7-page.html' },
  ]])
  assert.deepEqual(f.saved.map(({ dataUrl, ...file }) => [text(dataUrl), file]), [
    ['<p>1</p>', { subdirectory: 'pages', fileName: 'page-01.html', mimeType: 'text/html', directoryName: '发布会', overwrite: true, uniqueDirectory: true }],
    ['<p>2</p>', { subdirectory: 'pages', fileName: 'page-02.html', mimeType: 'text/html', directoryName: '发布会-2', overwrite: true, uniqueDirectory: false }],
    [cowartSlidesPlayerHtml('发布会-2', ['pages/page-01.html', 'pages/page-02.html'], 'function hiCanvasOfflineSlides(){}'),
      { fileName: 'Play.html', mimeType: 'text/html', directoryName: '发布会-2', overwrite: true }],
  ])
  assert.deepEqual(await setup().exportSlides('shape:deck', 'html'), { online: [] }, '没有要联网的')
})

test('没有页的幻灯片、不是幻灯片、中途停掉的，都不导出；超过 200 页或 20 MiB 的说明原因', async () => {
  const f = setup()
  await assert.rejects(f.exportSlides('shape:empty', 'image'), /还没有可导出的页面/)
  await assert.rejects(f.exportSlides('shape:page', 'image'), /请选择一个 AI 幻灯片/)
  const stopped = new AbortController()
  stopped.abort(new Error('停'))
  await assert.rejects(f.exportSlides('shape:deck', 'image', { signal: stopped.signal }), /停/)
  assert.deepEqual(f.saved, [])
  const huge = 'x'.repeat(21 * 1024 * 1024)
  const exportHuge = createSlidesExport({
    session: { store: { get: id => records.find(r => r.id === id), allRecords: () => records } }, channel: {}, theme: () => 'light',
    read: async () => huge, fetch: async () => new Response(new Blob(['png'], { type: 'image/png' })),
  })
  await assert.rejects(exportHuge('shape:deck', 'html'), /超过200页或20 MiB/)
})
